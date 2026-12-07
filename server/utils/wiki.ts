// Wiki mantida pela IA. Páginas em vault/wiki/<slug>.md (fonte da verdade, versionadas).
// Fluxo: a IA PROPÕE a estrutura (quais páginas) → você aprova → a IA ESCREVE cada página citando os fatos
// → você aprova o texto. Nada vira página aprovada sem você.
import { promises as fs } from 'node:fs'
import { collectEntities, itemsForPage, checkCitations, pageSlug, relatedBlock, citedRelated, type WikiSource, type WikiItem } from '../lib/wiki'
import { itemText } from '../lib/ask'
import { costOf } from '../lib/pricing'
import { resolvePerson } from '../lib/people'

export type PageStatus = 'proposed' | 'draft' | 'approved'
export interface WikiPage {
  slug: string, title: string, kind: string, summary: string, aliases: string[], status: PageStatus
  body: string, sources: string[], quality?: { sentences: number, uncited: number, invalid: number }
  model?: string, auditId?: string, updated: string, previous?: string
  seen: string[]   // itens já considerados ao escrever (o resto é "novo")
  edited?: string  // quando o usuário editou à mão pela última vez (a IA preserva o texto dele)
  corrected?: string[] // itens citados que o usuário corrigiu depois (a próxima atualização ajusta as frases)
  fresh?: number   // itens novos desde a última escrita (calculado, não salvo)
}

const KINDS = ['pessoa', 'sistema', 'processo', 'empresa', 'tema'] as const
const pagePath = (slug: string) => `wiki/${slug}.md`

// ---------- leitura ----------
export async function loadSources(): Promise<WikiSource[]> {
  const out: WikiSource[] = []
  for (const rel of await walkMarkdown(resolveInVault('extractions'))) {
    const { entry } = await readEntry(rel)
    const x = entry.extra ?? {}
    out.push({ capture: x.capture, created: entry.created, entities: x.entities ?? [],
      items: (x.items ?? []).map((i: any) => ({ id: i.id, kind: i.kind, statement: i.statement, quote: i.quote, status: i.status, relevance: i.relevance })) })
  }
  return out
}

const toPage = (e: Entry): WikiPage => ({
  slug: e.path.replace(/^wiki\/|\.md$/g, ''), title: e.title ?? e.id, body: e.body, updated: e.created,
  kind: e.extra?.kind ?? 'tema', summary: e.extra?.summary ?? '', aliases: e.extra?.aliases ?? [],
  status: e.extra?.status ?? 'proposed', sources: e.extra?.sources ?? [], quality: e.extra?.quality,
  model: e.extra?.model, auditId: e.extra?.auditId, previous: e.extra?.previous, seen: e.extra?.seen ?? [],
  edited: e.extra?.edited, corrected: e.extra?.corrected ?? [],
})

export async function listPages(): Promise<WikiPage[]> {
  const { rows } = await db().query(`select path from documents where type = 'wiki'`)
  const pages = await Promise.all(rows.map(async r => toPage((await readEntry(r.path)).entry)))
  const sources = pages.some(p => p.status !== 'proposed') ? await loadSources() : []
  for (const p of pages) if (p.status !== 'proposed') p.fresh = newItems(p, sources).length + (p.corrected?.length ?? 0)
  return pages.sort((a, b) => a.title.localeCompare(b.title))
}

export async function getPage(slug: string): Promise<WikiPage | null> {
  try { return toPage((await readEntry(pagePath(slug))).entry) } catch { return null }
}

async function savePage(p: WikiPage, msg: string) {
  await saveEntry({
    id: `wiki-${p.slug}`, type: 'wiki', title: p.title, tags: ['wiki', p.kind], created: p.updated, attachments: [],
    body: p.body, path: pagePath(p.slug),
    extra: { kind: p.kind, summary: p.summary, aliases: p.aliases, status: p.status, sources: p.sources,
      quality: p.quality, model: p.model, auditId: p.auditId, previous: p.previous, seen: p.seen, edited: p.edited, corrected: p.corrected?.length ? p.corrected : undefined },
  }, msg)
}

export async function deletePage(slug: string) {
  await fs.rm(resolveInVault(pagePath(slug)), { force: true })
  await db().query('delete from documents where id = $1', [`wiki-${slug}`])
  scheduleCommit(`wiki: página descartada ${slug}`)
}

export async function approvePage(slug: string) {
  const p = await getPage(slug)
  if (!p) throw createError({ statusCode: 404 })
  if (p.status === 'proposed') throw createError({ statusCode: 400, message: 'a página ainda não foi escrita' })
  p.status = 'approved'
  p.previous = undefined
  await savePage(p, `wiki: aprovada ${p.title}`)
  return p
}

/** Edição à mão: o texto do usuário passa a valer como está (citações inventadas são removidas). */
export async function editPage(slug: string, markdown: string, title?: string) {
  const p = await getPage(slug)
  if (!p) throw createError({ statusCode: 404 })
  const { rows } = await db().query('select id from items where id = any($1)', [[...markdown.matchAll(/\[\^([^\]\s]+)\]/g)].map(m => m[1])])
  const check = checkCitations(markdown, new Set(rows.map((r: any) => r.id)))
  p.body = check.markdown.trim()
  if (title?.trim()) p.title = title.trim()
  p.sources = check.cited
  p.quality = { sentences: check.sentences, uncited: check.uncited, invalid: check.invalid.length }
  p.edited = new Date().toISOString()
  p.updated = p.edited
  if (p.status === 'proposed') p.status = 'approved'
  await savePage(p, `wiki: editada à mão ${p.title}`)
  return p
}

/** Volta para o texto aprovado anterior (descarta o rascunho reescrito). */
export async function revertPage(slug: string) {
  const p = await getPage(slug)
  if (!p?.previous) throw createError({ statusCode: 400, message: 'não há versão aprovada anterior' })
  p.body = p.previous
  p.previous = undefined
  p.status = 'approved'
  await savePage(p, `wiki: rascunho descartado ${p.title}`)
  return p
}

// ---------- 1) propor estrutura ----------
const PLAN_SYSTEM = `Você organiza a wiki pessoal de um desenvolvedor que está assumindo o setor de logística de uma empresa de varejo.
Recebe a lista de entidades citadas nas conversas e documentos dele (com quantas capturas citam cada uma) e as páginas que já existem.
Proponha as páginas que valem a pena: pessoas com papel relevante, sistemas, processos, empresas parceiras e temas recorrentes.
PRIORIDADE: conhecimento durável do setor (regras de negócio, sistemas e integrações, processos, responsabilidades). Não proponha páginas sobre assuntos do dia a dia (reuniões, ferramentas de comunicação, combinações).

Regras:
- Agrupe grafias diferentes da mesma coisa numa página só (ex.: "Robson Silva (Nalin)" e "Robson Silva"). Em "aliases" liste TODAS as grafias da lista que pertencem à página, copiadas exatamente.
- Para pessoas cadastradas, o título é o nome cadastrado.
- Não proponha páginas para coisas vistas uma vez só, a não ser que sejam claramente centrais. Não proponha páginas para IPs, comandos ou valores soltos: eles entram na página do sistema.
- Não repita páginas que já existem (pode acrescentar aliases a elas em "pages", usando o mesmo título).
- Títulos curtos em português. summary: 1 frase dizendo o que a página vai cobrir.
- rationale: 2-4 frases explicando os critérios usados.`

const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['pages', 'rationale'],
  properties: {
    pages: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'kind', 'summary', 'aliases'],
      properties: { title: { type: 'string' }, kind: { type: 'string', enum: KINDS }, summary: { type: 'string' }, aliases: { type: 'array', items: { type: 'string' } } } } },
    rationale: { type: 'string' },
  },
}

async function planInput() {
  const entities = collectEntities(await loadSources())
  const people = await listPeople()
  const existing = await listPages()
  const list = entities.filter(e => e.captures >= 2 || resolvePerson(e.name, people)).slice(0, 400)
  const text = [
    'PESSOAS CADASTRADAS:', ...people.map(p => `- ${p.name}${p.me ? ' (o usuário)' : ''}${p.aliases.length ? ` — aparece como: ${p.aliases.join(', ')}` : ''}`),
    '', 'PÁGINAS QUE JÁ EXISTEM:', ...(existing.length ? existing.map(p => `- ${p.title} (${p.kind})`) : ['(nenhuma)']),
    '', 'ENTIDADES (tipo · capturas · grafias):', ...list.map(e => `- [${e.type} · ${e.captures}] ${e.variants.join(' | ')}`),
  ].join('\n')
  return { text, entities, people, existing }
}

export async function estimatePlan() {
  const { text } = await planInput()
  const m = stageModels()
  const cost = costOf(m.extract, { input: Math.ceil((text.length + PLAN_SYSTEM.length) / 4) + 400, cachedInput: 0, output: 4000 }) ?? 0
  return { model: m.extract, cost }
}

export async function planWiki() {
  const { text, entities, people, existing } = await planInput()
  const { data, record } = await aiJson<{ pages: { title: string, kind: string, summary: string, aliases: string[] }[], rationale: string }>({
    stage: 'wiki', model: stageModels().extract, schemaName: 'wiki_plan', schema: PLAN_SCHEMA,
    messages: [{ role: 'system', content: PLAN_SYSTEM }, { role: 'user', content: text }],
  })
  const known = new Set(entities.flatMap(e => e.variants))
  const created: string[] = []
  for (const p of data.pages) {
    const person = p.kind === 'pessoa' ? resolvePerson(p.title, people) ?? p.aliases.map(a => resolvePerson(a, people)).find(Boolean) : null
    const title = person?.name ?? p.title.trim()
    const slug = pageSlug(title)
    // só grafias que existem de fato (a IA não inventa apelidos), mais os cadastrados da pessoa
    const aliases = [...new Set([title, ...p.aliases.filter(a => known.has(a)), ...(person ? [person.name, ...person.aliases] : [])])]
    const old = existing.find(x => x.slug === slug)
    if (old) {
      const merged = [...new Set([...old.aliases, ...aliases])]
      if (merged.length !== old.aliases.length) await savePage({ ...old, aliases: merged }, `wiki: novos nomes para ${old.title}`)
      continue
    }
    await savePage({ slug, title, kind: p.kind, summary: p.summary, aliases, status: 'proposed', body: '', sources: [], seen: [],
      model: record.model, auditId: record.id, updated: new Date().toISOString() }, `wiki: página proposta ${title}`)
    created.push(slug)
  }
  emit('wiki.changed', {})
  return { created, rationale: data.rationale, cost: record.cost }
}

// ---------- 2) escrever / atualizar página ----------
const FOCUS = `FOCO: o objetivo é registrar conhecimento durável do setor — regras de negócio, como os sistemas funcionam e se integram, processos, responsabilidades, problemas conhecidos e decisões. Combinações do dia a dia (horários, "me manda", cobranças, conversa) não entram.`

const PAGE_SYSTEM = `Você escreve uma página da wiki pessoal de um desenvolvedor que está assumindo o setor de logística de uma empresa de varejo.
Recebe o assunto da página e uma lista de itens de conhecimento extraídos das conversas e documentos dele, cada um com um ID.
${FOCUS}
Escreva em Markdown, em português, no estilo de uma página de wiki objetiva (como Notion/Wikipedia interna):

- Comece com um parágrafo curto dizendo o que é / quem é.
- Depois seções "## ..." conforme fizer sentido (ex.: Regras de negócio, Como funciona, Responsabilidades, Sistemas envolvidos, Problemas conhecidos). Use listas quando ajudar.
- Termine com "## Perguntas em aberto" se houver perguntas relevantes.
- TODA frase com informação termina com a citação do(s) item(ns) que a sustentam no formato [^ID] (ex.: "... no servidor 10.11.0.24 [^20250115-112700-e2c6.1]."). Nunca invente IDs. Não escreva nada que não esteja nos itens.
- Itens do tipo inferência: deixe claro no texto ("provavelmente", "aparentemente") e cite.
- Para outras páginas da wiki, use [[Título exato]] (somente títulos da lista fornecida).
- A página é renderizada como um documento do Notion. Use os blocos quando deixarem a leitura melhor (sem exagero):
  - "> [!warning] Título" + linhas "> ..." → callout (tipos: info, tip, warning, danger, note). Bom para regras críticas, riscos e pegadinhas.
  - "- [ ] tarefa" / "- [x] feita" → lista de tarefas (pendências reais citadas nos itens).
  - Tabelas Markdown (| Coluna | ... |) para comparar sistemas, campos, códigos, origens/destinos.
  - "1. passo" para processos passo a passo; sublistas com 2 espaços.
  - "<details>" + "<summary>Título</summary>" ... "</details>" → seção recolhível para detalhes técnicos longos.
  - Blocos de código com \`\`\`linguagem para SQL, configs, URLs e comandos.
  - **negrito**, *itálico*, \`código\`, "---" para divisor.
  - Citações [^ID] valem dentro de qualquer bloco (inclusive células de tabela).
- Use sempre o nome principal das pessoas (lista fornecida), nunca variações como "(Nalin)" ou apelidos.
- rationale: 2-3 frases sobre como organizou a página e o que deixou de fora.`

const UPDATE_SYSTEM = `${PAGE_SYSTEM}

ATUALIZAÇÃO: você recebe a PÁGINA ATUAL e SOMENTE ITENS NOVOS.
- Preserve o texto atual e TODAS as citações existentes; não apague informação que não foi contradita.
- Integre os itens novos na seção certa (crie seção se precisar). Itens novos sem nada relevante podem ser ignorados.
- Se um item novo CONTRADIZ ou muda algo da página, atualize o texto e, logo abaixo, acrescente uma linha
  "> **Mudou:** antes <o que era> [^ID-antigo]; agora <o que é> [^ID-novo]." para o usuário revisar.
- rationale: diga o que entrou, o que mudou e o que foi ignorado.`

const EDITED_NOTE = `
ATENÇÃO: a PÁGINA ATUAL foi editada à mão pelo usuário. O texto dele tem prioridade:
- mantenha literalmente as frases, a estrutura, os títulos e os blocos que ele escreveu (inclusive frases sem citação);
- só ACRESCENTE informação dos itens novos (na seção certa ou em seção nova) e, se algo novo contradiz o texto dele,
  NÃO altere a frase dele: acrescente logo abaixo "> **Mudou:** ..." explicando, para ele decidir.`

const PAGE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['markdown', 'rationale'],
  properties: { markdown: { type: 'string' }, rationale: { type: 'string' } },
}

const KIND_LABEL: Record<string, string> = { fact: 'fato', inference: 'inferência', question: 'pergunta' }
const aliasesOf = (p: WikiPage) => p.aliases.length ? p.aliases : [p.title]
/** Itens ainda não considerados por esta página (rejeitados e cotidiano ficam de fora). */
function newItems(p: WikiPage, sources: WikiSource[], max = Infinity) {
  return itemsForPage(aliasesOf(p), sources, max, new Set(p.seen))
}
const BATCH = 120
const RELATED = 20 // máximo de itens "parecidos" por página
const RELATED_DIST = 0.4 // distância cosseno máxima até o centro do assunto

/** Itens parecidos com o assunto da página (centro dos vetores dos itens dela) que não citam o nome dela.
 *  Usa só vetores já gravados: não custa nada aqui. */
async function relatedItems(anchors: string[], exclude: string[]) {
  if (!anchors.length) return []
  const { rows } = await db().query(
    `with c as (select avg(embedding) as v from item_vectors where item_id = any($1))
     select i.id, i.kind, i.statement from items i join item_vectors v on v.item_id = i.id, c
     where c.v is not null and ${USABLE} and not (i.id = any($2)) and (v.embedding <=> c.v) < $3
     order by v.embedding <=> c.v limit $4`, [anchors, exclude, RELATED_DIST, RELATED]).catch((e) => { console.warn('[wiki] relacionados', e.message); return { rows: [] } })
  return rows as { id: string, kind: string, statement: string }[]
}

async function pageInput(p: WikiPage, sources?: WikiSource[]) {
  sources ??= await loadSources()
  const update = !!p.body && p.seen.length > 0
  const items = newItems(p, sources, BATCH)
  // âncoras: tudo que já é desta página (citado + o que bate pelo nome); exclui o que ela já viu ou recebe agora
  const byName = itemsForPage(aliasesOf(p), sources, 400).map(i => i.id)
  const anchors = [...new Set([...p.sources, ...byName])]
  const related = items.length ? await relatedItems(anchors, [...new Set([...anchors, ...p.seen, ...items.map(i => i.id)])]) : []
  const glossary = await glossaryBlock()
  const fixed = p.corrected?.length ? (await db().query('select id, status, statement from items where id = any($1)', [p.corrected])).rows : []
  const pages = await listPages()
  const people = await listPeople()
  const text = [
    `PÁGINA: ${p.title} (${p.kind})`, `ESCOPO: ${p.summary}`, `NOMES/GRAFIAS: ${p.aliases.join(' | ')}`,
    '', 'PESSOAS (nome principal ← como aparecem):', ...people.map(x => `- ${x.name}${x.aliases.length ? ` ← ${x.aliases.join(', ')}` : ''}`),
    '', 'OUTRAS PÁGINAS DA WIKI:', ...pages.filter(x => x.slug !== p.slug).map(x => `- ${x.title}`),
    ...(glossary ? ['', glossary] : []),
    ...(update ? ['', 'PÁGINA ATUAL:', p.body] : []),
    ...(fixed.length ? ['', 'ITENS CITADOS QUE O USUÁRIO CORRIGIU (ajuste as frases que os citam; se descartado, remova a frase e a citação; o glossário vale):',
      ...fixed.map((i: any) => `[${i.id}] ${i.status === 'rejected' || i.status === 'corrected' ? 'DESCARTADO' : `agora diz: ${i.statement}`}`)] : []),
    '', update ? 'ITENS NOVOS:' : 'ITENS:', ...items.map(i => `[${i.id}] (${KIND_LABEL[i.kind]}) ${i.statement}`),
    ...(related.length ? ['', ...relatedBlock(related)] : []),
  ].join('\n')
  return { text, items, related, update: update || fixed.length > 0 }
}

export async function estimatePages(slugs: string[]) {
  const sources = await loadSources()
  const m = stageModels()
  let cost = 0
  let items = 0
  let updates = 0
  for (const slug of slugs) {
    const p = await getPage(slug)
    if (!p) continue
    const r = await pageInput(p, sources)
    if (!r.items.length && !p.corrected?.length) continue
    items += r.items.length + (p.corrected?.length ?? 0)
    if (r.update) updates++
    // atualização devolve a página inteira: saída proporcional ao tamanho dela
    const out = r.update ? Math.ceil(p.body.length / 3) + 1500 : 3500
    cost += costOf(m.extract, { input: Math.ceil((r.text.length + UPDATE_SYSTEM.length) / 4) + 300, cachedInput: 0, output: out }) ?? 0
  }
  // itens ainda sem vetor são indexados antes (para achar os relacionados); custo de embedding é mínimo
  const missing = await missingVectors()
  const indexing = missing.length ? costOf(m.embed, { input: missing.reduce((s, r) => s + itemText(r).length / 4, 0), cachedInput: 0, output: 0 }) ?? 0 : 0
  return { model: m.extract, cost: cost + indexing, pages: slugs.length, items, updates, toIndex: missing.length, indexing }
}

export async function writePage(slug: string, sources?: WikiSource[]) {
  const p = await getPage(slug)
  if (!p) throw new Error(`página ${slug} não existe`)
  const { text, items, related, update } = await pageInput(p, sources)
  if (!items.length && !p.corrected?.length) throw new Error(update ? 'nada novo para esta página' : 'nenhum item de conhecimento encontrado para esta página')
  const { data, record } = await aiJson<{ markdown: string, rationale: string }>({
    stage: 'wiki', model: stageModels().extract, schemaName: 'wiki_page', schema: PAGE_SCHEMA,
    messages: [{ role: 'system', content: update ? UPDATE_SYSTEM + (p.edited ? EDITED_NOTE : '') : PAGE_SYSTEM }, { role: 'user', content: text }],
  })
  // citações válidas: as que a página já tinha + os itens enviados agora
  // (itens descartados/corrigidos pelo usuário deixam de valer como fonte)
  const dropped = p.corrected?.length
    ? new Set((await db().query(`select id from items where id = any($1) and status in ('rejected', 'corrected')`, [p.corrected])).rows.map((r: any) => r.id))
    : new Set<string>()
  const valid = new Set([...(update ? p.sources : []), ...items.map(i => i.id), ...related.map(i => i.id)].filter(id => !dropped.has(id)))
  const check = checkCitations(data.markdown.replace(/^#\s+.*\n+/, ''), valid)
  const next: WikiPage = {
    ...p, body: check.markdown.trim(), sources: check.cited, status: 'draft', model: record.model, auditId: record.id,
    quality: { sentences: check.sentences, uncited: check.uncited, invalid: check.invalid.length },
    previous: p.status === 'approved' ? p.body : p.previous, updated: new Date().toISOString(),
    seen: [...new Set([...p.seen, ...items.map(i => i.id), ...citedRelated(related.map(i => i.id), check.cited)])], fresh: undefined,
    corrected: [],
  }
  await savePage(next, `wiki: ${update ? 'atualização' : 'rascunho'} de ${p.title}`)
  return { page: next, cost: record.cost }
}

/** Páginas escritas que têm itens novos. */
export async function pageFresh(p: WikiPage) { return p.status === 'proposed' ? 0 : newItems(p, await loadSources()).length + (p.corrected?.length ?? 0) }

export async function stalePages() {
  return (await listPages()).filter(p => p.status !== 'proposed' && (p.fresh ?? 0) > 0).map(p => p.slug)
}

// ---------- fila de escrita (sequencial; progresso por eventos) ----------
let writing: { slugs: string[], done: number, failed: number, cost: number, current?: string } | null = null
export const writingStatus = () => writing

export function queueWrite(slugs: string[]) {
  if (writing) throw createError({ statusCode: 409, message: 'a wiki já está sendo escrita' })
  writing = { slugs, done: 0, failed: 0, cost: 0 }
  ;(async () => {
    const sources = await loadSources()
    try { await syncVectors() } catch (e: any) { console.warn('[wiki] não indexei vetores', e.message) } // sem vetores, só fica sem os relacionados
    for (const slug of slugs) {
      writing!.current = slug
      emit('wiki.progress', { ...writing! })
      try {
        const r = await writePage(slug, sources)
        writing!.cost += r.cost ?? 0
        writing!.done++
      } catch (e: any) {
        writing!.failed++
        emit('wiki.failed', { slug, error: e.message })
        if (e instanceof BudgetError) break
      }
      emit('wiki.changed', {})
    }
    const final = { ...writing! }
    writing = null
    emit('wiki.done', final)
  })()
}
