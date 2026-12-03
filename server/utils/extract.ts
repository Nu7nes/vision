import { promises as fs } from 'node:fs'
import path from 'node:path'
import { redact } from '../lib/redact'
import { verifyItems, type RawItem } from '../lib/quotes'
import { documentKind } from '../lib/documents'
import { peopleContext } from '../lib/people'
import { CATEGORIES, FOCUS_RULES, relevanceOf } from '../lib/relevance'

const SYSTEM = `Você é o organizador da base de conhecimento pessoal de um desenvolvedor que está assumindo o setor de logística de uma empresa de varejo.
Ele envia de tudo: conversas de WhatsApp, transcrições de reuniões, prints, PDFs, planilhas, trechos de código, relatos de bugs.
Sua tarefa: entender do que se trata e extrair conhecimento útil, separando rigorosamente:

- "fact": algo DITO EXPLICITAMENTE no material. Obrigatório "quote" com trecho LITERAL copiado do texto (sem parafrasear, sem corrigir erros de digitação, até ~200 caracteres, um trecho contínuo). Se não conseguir citar literalmente, NÃO é fato. Informação vista apenas em imagem não pode ser fato (não há como citar): use inference.
- "inference": sua interpretação, dedução ou conexão que não está escrita. Explique em "reasoning" e dê "confidence" (0 a 1). "quote" pode trazer o trecho que motivou ou ficar vazio.
- "question": dúvida em aberto que o desenvolvedor deveria esclarecer (ambiguidades, regras incompletas, contradições).

Regras:
- Statements autossuficientes (entendíveis sem o material original), em português.
- Prefira poucos itens relevantes a muitos triviais. Ignore saudações, conversa fiada e combinações pessoais.
${FOCUS_RULES}
- Atribua falas a quem falou quando relevante ("Segundo Fulano, ..."). Em transcrições com falantes "A", "B", tente inferir quem é quem pelo contexto, mas trate isso como inference.
- Valores mascarados como *** ou [token omitido] são segredos removidos de propósito: nunca tente reconstruí-los.
- topics: 1 a 5 temas curtos em minúsculas (ex.: "frete", "expedição", "integração jadlog").
- entities: sistemas, pessoas, transportadoras, tabelas, APIs, servidores, processos citados.
- rationale: em 2-4 frases, explique COMO você interpretou o material: do que se trata, o que considerou relevante, o que deliberadamente ignorou e por quê. Isso é auditado pelo usuário.`

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'topics', 'entities', 'items', 'rationale'],
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    topics: { type: 'array', items: { type: 'string' } },
    entities: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'type'],
        properties: { name: { type: 'string' }, type: { type: 'string', enum: ['pessoa', 'sistema', 'empresa', 'processo', 'dado', 'outro'] } },
      },
    },
    items: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['kind', 'category', 'statement', 'quote', 'confidence', 'reasoning'],
        properties: {
          kind: { type: 'string', enum: ['fact', 'inference', 'question'] },
          category: { type: 'string', enum: CATEGORIES },
          statement: { type: 'string' },
          quote: { type: 'string' },
          confidence: { type: 'number' },
          reasoning: { type: 'string' },
        },
      },
    },
    rationale: { type: 'string' },
  },
}

interface Extraction {
  title: string, summary: string, topics: string[], rationale: string
  entities: { name: string, type: string }[]
  items: RawItem[]
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const MAX_IMAGES = 8

export const extractionPath = (capture: Entry) => capture.path.replace(/^inbox\//, 'extractions/')
export const extractionId = (captureId: string) => `${captureId}.x`

/** Monta o material (texto + imagens) que a IA vai ler. */
async function buildMaterial(capture: Entry) {
  let text = capture.body
  const images: { type: 'image_url', image_url: { url: string, detail: string } }[] = []
  for (const rel of capture.attachments) {
    const name = path.basename(rel)
    const kind = documentKind(name)
    if (kind === 'image') {
      if (images.length >= MAX_IMAGES) { text += `\n\n[imagem ${name} não enviada: limite de ${MAX_IMAGES} por captura]`; continue }
      const ext = name.split('.').pop()!.toLowerCase()
      const b64 = (await fs.readFile(resolveInVault(rel))).toString('base64')
      images.push({ type: 'image_url', image_url: { url: `data:${MIME[ext]};base64,${b64}`, detail: 'low' } })
      continue
    }
    let derived: string | null
    try {
      derived = await deriveText(rel, capture.id)
    } catch (e: any) {
      // Áudio/PDF/planilha que falha deixa a extração sem o principal: falha o job em vez de gerar algo inútil.
      if (kind === 'audio' || kind === 'pdf' || kind === 'sheet') throw new Error(`não foi possível ler ${name}: ${e.message}`)
      derived = `[falha ao ler ${name}: ${e.message}]`
    }
    if (derived) text += `\n\n--- conteúdo de ${name} ---\n${derived}`
  }
  return { text: redact(text), images }
}

export async function extractCapture(capture: Entry) {
  const m = stageModels()
  const step = (s: string) => { setJobStep(capture.id, s) }
  step('lendo anexos')
  const { text, images } = await buildMaterial(capture)
  const header = [`origem: ${capture.source ?? 'desconhecida'}`, capture.title && `título: ${capture.title}`,
    capture.tags.length && `tags: ${capture.tags.join(', ')}`].filter(Boolean).join('\n')
  const people = [peopleContext(await listPeople()), await glossaryBlock()].filter(Boolean).join('\n\n')
  step(`extraindo com ${m.extract}`)
  const messages: Msg[] = [
    { role: 'system', content: people ? `${SYSTEM}\n\n${people}` : SYSTEM },
    { role: 'user', content: [{ type: 'text', text: `${header}\n\nMATERIAL:\n${text || '(sem texto — ver imagens)'}` }, ...images] },
  ]

  const run = (stage: Stage, model: string) =>
    aiJson<Extraction>({ stage, model, captureId: capture.id, messages, schemaName: 'extraction', schema: SCHEMA })

  let { data: out, record } = await run('extract', m.extract)
  let items = verifyItems(out.items, text)

  // Escalada: se o modelo barato inventou a maioria das citações, tenta com o modelo forte.
  const facts = out.items.filter(i => i.kind === 'fact').length
  const demoted = items.filter(i => i.demoted).length
  let escalation: string | undefined
  if (facts >= 2 && demoted / facts > 0.5 && m.strong && m.strong !== record.model) {
    escalation = `${demoted} de ${facts} fatos de ${record.model} tinham citação inexistente; reprocessado com ${m.strong}`
    step(`escalando para ${m.strong}`)
    try {
      ;({ data: out, record } = await run('escalate', m.strong))
      items = verifyItems(out.items, text)
    } catch (e: any) {
      escalation += ` (falhou: ${e.message}; mantido o resultado original)`
    }
  }

  const final = items.map((it, i) => ({
    id: `${capture.id}.${i + 1}`, kind: it.kind, statement: it.statement.trim(),
    quote: it.quote?.trim() || undefined, quoteVerified: it.quoteVerified, demoted: it.demoted || undefined,
    confidence: it.confidence, reasoning: it.reasoning?.trim() || undefined, status: 'auto',
    category: (it as any).category, relevance: relevanceOf((it as any).category),
  }))

  const md = [
    `> ${out.summary}`,
    '',
    ...(['fact', 'inference', 'question'] as const).flatMap((k) => {
      const list = final.filter(i => i.kind === k)
      if (!list.length) return []
      const h = { fact: '## Fatos', inference: '## Inferências', question: '## Perguntas em aberto' }[k]
      return [h, ...list.map(i => `- ${i.statement}${i.quote ? `\n  > "${i.quote}"` : ''}`), '']
    }),
    '## Como a IA interpretou',
    out.rationale,
  ].join('\n')

  const entry: Entry = {
    id: extractionId(capture.id),
    type: 'extraction',
    title: out.title,
    source: capture.source,
    tags: out.topics.map(t => t.toLowerCase()),
    created: new Date().toISOString(),
    attachments: [],
    body: md,
    path: extractionPath(capture),
    extra: {
      capture: capture.id, model: record.model, auditId: record.id, escalation,
      summary: out.summary, rationale: out.rationale, topics: out.topics, entities: out.entities, items: final,
    },
  }
  await saveEntry(entry, `extração: ${out.title}`)
  return entry
}

// ---------- Fila de processamento (em memória, concorrência limitada, publica eventos) ----------
const CONCURRENCY = 2
const queue: Entry[] = []
const queued = new Set<string>()
let active = 0
let paused: string | null = null
// lote atual: para avisar "5 de 5 concluídas, US$x" quando a fila esvazia
let batch = { total: 0, done: 0, failed: 0, cost: 0 }

export interface Job { id: string, title: string, status: 'queued' | 'running', step?: string, startedAt?: string }
const jobs = new Map<string, Job>()
// mais recente no topo (padrão de todas as listas de execução)
export const currentJobs = () => [...jobs.values()].reverse()

export function setJobStep(id: string, step: string) {
  const j = jobs.get(id)
  if (!j) return
  j.step = step
  emit('job.step', { id, title: j.title, step })
}

const queueChanged = () => emit('queue.changed', { ...queueStatus(), jobs: currentJobs(), batch })

export function queueExtraction(capture: Entry) {
  if (!aiEnabled() || queued.has(capture.id)) return
  queued.add(capture.id)
  queue.push(capture)
  if (!active && queue.length === 1) batch = { total: 0, done: 0, failed: 0, cost: 0 }
  batch.total++
  jobs.set(capture.id, { id: capture.id, title: capture.title || capture.body.slice(0, 60), status: 'queued' })
  emit('job.queued', { id: capture.id, title: jobs.get(capture.id)!.title })
  queueChanged()
  pump()
}

function pump() {
  while (!paused && active < CONCURRENCY && queue.length) {
    const c = queue.shift()!
    active++
    const job = jobs.get(c.id)!
    job.status = 'running'
    job.startedAt = new Date().toISOString()
    emit('job.started', { id: c.id, title: job.title })
    queueChanged()
    extractCapture(c)
      .then(async (x) => {
        const items: any[] = x.extra?.items ?? []
        // custo só desta execução (a captura pode ter sido processada antes)
        const { rows } = await db().query('select coalesce(sum(cost),0)::float as cost from ai_calls where capture_id = $1 and ts >= $2',
          [c.id, job.startedAt])
        batch.done++
        batch.cost += rows[0].cost
        emit('job.done', {
          id: c.id, title: x.title, cost: rows[0].cost,
          facts: items.filter(i => i.kind === 'fact').length, inferences: items.filter(i => i.kind === 'inference').length,
          questions: items.filter(i => i.kind === 'question').length, escalation: x.extra?.escalation,
        })
      })
      .catch((e) => {
        console.error(`[extract] ${c.id}:`, e.message)
        batch.failed++
        emit('job.failed', { id: c.id, title: job.title, error: e.message, budget: e instanceof BudgetError })
        if (e instanceof BudgetError) {
          paused = e.message
          for (const q of queue.splice(0)) { queued.delete(q.id); jobs.delete(q.id) }
          emit('budget.paused', { reason: e.message })
        }
      })
      .finally(() => {
        active--
        queued.delete(c.id)
        jobs.delete(c.id)
        queueChanged()
        if (!active && !queue.length && batch.total > 1) emit('batch.done', { ...batch })
        pump()
      })
  }
}
export const isExtracting = (id: string) => queued.has(id)
export const queueStatus = () => ({ pending: queue.length, active, paused })
export const resumeQueue = () => { paused = null; pump() }
