// Correções do usuário e glossário da base.
// - corrigir um item: o item vira "corrected", a correção vira um fato confirmado (vault/extractions/corrections/...)
// - "vale para tudo": entra no glossário (vault/glossary.md), enviado à IA em extração, wiki e perguntas
// - reavaliar: acha itens afetados e a IA propõe manter/reescrever/descartar; o usuário decide cada um
import type { Entry } from './vault'
import { costOf } from '../lib/pricing'
import { glossaryPrompt, correctionItem, searchTerms, likePatterns, applyProposal, REVIEW_SYSTEM, REVIEW_SCHEMA, type GlossaryTerm, type Proposal } from '../lib/corrections'

const GLOSSARY = 'glossary.md'
const corrPath = (id: string) => `extractions/corrections/${id}.md`

// ---------- glossário ----------
export async function listGlossary(): Promise<GlossaryTerm[]> {
  try { return (await readEntry(GLOSSARY)).entry.extra?.terms ?? [] } catch { return [] }
}
async function saveGlossary(terms: GlossaryTerm[], msg: string) {
  await saveEntry({
    id: 'glossary', type: 'glossary', title: 'Glossário da base', tags: ['glossario'], created: new Date().toISOString(), attachments: [],
    path: GLOSSARY, extra: { terms },
    body: ['# Glossário da base', '', 'Definições do usuário. Têm prioridade sobre qualquer interpretação da IA.', '', ...terms.map(t => `- **${t.term}**: ${t.meaning}`)].join('\n'),
  }, msg)
}
export async function upsertTerm(t: { id?: string, term: string, meaning: string, fromItem?: string }) {
  const terms = await listGlossary()
  const i = terms.findIndex(x => x.id === t.id || x.term.toLowerCase() === t.term.trim().toLowerCase())
  const term: GlossaryTerm = { id: t.id ?? terms[i]?.id ?? `g-${newId()}`, term: t.term.trim(), meaning: t.meaning.trim(), created: terms[i]?.created ?? new Date().toISOString(), fromItem: t.fromItem ?? terms[i]?.fromItem }
  if (i >= 0) terms[i] = term
  else terms.push(term)
  await saveGlossary(terms, `glossário: ${term.term}`)
  emit('glossary.changed', {})
  return term
}
export async function removeTerm(id: string) {
  const terms = (await listGlossary()).filter(t => t.id !== id)
  await saveGlossary(terms, 'glossário: termo removido')
  emit('glossary.changed', {})
}
/** Bloco pronto para os prompts ('' se vazio). */
export const glossaryBlock = async () => glossaryPrompt(await listGlossary())

// ---------- itens (arquivo de extração é a fonte da verdade) ----------
async function itemFile(id: string) {
  const { rows } = await db().query('select d.path from items i join documents d on d.id = i.document_id where i.id = $1', [id])
  if (!rows[0]) throw createError({ statusCode: 404, message: 'item não encontrado' })
  const { entry } = await readEntry(rows[0].path)
  const item = entry.extra?.items?.find((i: any) => i.id === id)
  return { entry, item }
}

// ---------- correção ----------
export interface Correction {
  id: string, created: string, text: string, corrects: string, original: string
  term?: string, meaning?: string, terms: string[]
  candidates?: string[], proposals?: Proposal[], reviewCost?: number
}
const toCorrection = (e: Entry): Correction => ({ ...(e.extra?.correction ?? {}), id: e.id, created: e.created })

export async function getCorrection(id: string) {
  try { return toCorrection((await readEntry(corrPath(id))).entry) } catch { return null }
}
async function saveCorrection(c: Correction, msg: string) {
  const { entry } = await readEntry(corrPath(c.id)).catch(() => ({ entry: null as Entry | null }))
  const items = entry?.extra?.items ?? [correctionItem({ id: c.id, text: c.text, corrects: c.corrects })]
  await saveEntry({
    id: c.id, type: 'extraction', title: `Correção: ${c.text.slice(0, 70)}`, tags: ['correcao'], created: c.created, attachments: [],
    path: corrPath(c.id),
    body: `**Correção do usuário**\n\n${c.text}\n\nCorrige: "${c.original}"`,
    extra: { capture: null, summary: c.text, topics: ['correção'], entities: [], items, correction: { ...c } },
  }, msg)
}

export async function listCorrections(): Promise<Correction[]> {
  const { rows } = await db().query(`select path from documents where path like 'extractions/corrections/%' order by created_at desc`)
  return Promise.all(rows.map(async r => toCorrection((await readEntry(r.path)).entry)))
}

/** Corrige um item: o errado sai de circulação, a correção vira fato confirmado (e, se quiser, regra do glossário). */
export async function correctItem(itemId: string, o: { text: string, term?: string, meaning?: string }) {
  if (!o.text?.trim()) throw createError({ statusCode: 400, message: 'escreva a correção' })
  const { entry, item } = await itemFile(itemId)
  const id = `corr-${newId()}`
  item.status = 'corrected'
  item.correctedBy = id
  await saveEntry(entry, `corrigido: ${item.statement.slice(0, 60)}`)
  const c: Correction = {
    id, created: new Date().toISOString(), text: o.text.trim(), corrects: itemId, original: item.statement,
    term: o.term?.trim() || undefined, meaning: o.meaning?.trim() || undefined,
    terms: searchTerms(`${o.text} ${item.statement} ${item.quote ?? ''}`, o.term),
  }
  await saveCorrection(c, `correção: ${c.text.slice(0, 60)}`)
  if (c.term && c.meaning) await upsertTerm({ term: c.term, meaning: c.meaning, fromItem: itemId })
  await markPagesStale([itemId])
  emit('item.updated', { id: itemId, status: 'corrected' })
  return c
}

// ---------- itens afetados ----------
const OPEN = `i.status in ('auto', 'confirmed') and i.id not like 'corr-%'`
async function findAffected(c: Correction): Promise<any[]> {
  const pats = likePatterns(c.terms)
  const byText = pats.length ? (await db().query(
    `select i.id from items i where ${OPEN} and i.id <> $2 and (i.statement ilike any($1) or coalesce(i.quote, '') ilike any($1)) limit 60`, [pats, c.corrects])).rows : []
  // parecidos com o item corrigido (usa o vetor que já existe: sem custo)
  const near = (await db().query(
    `select i.id from item_vectors v join items i on i.id = v.item_id, (select embedding from item_vectors where item_id = $1) q
     where ${OPEN} and i.id <> $1 and (v.embedding <=> q.embedding) < 0.35 order by v.embedding <=> q.embedding limit 20`, [c.corrects]).catch(() => ({ rows: [] }))).rows
  const ids = [...new Set([...byText, ...near].map(r => r.id))].slice(0, 60)
  if (!ids.length) return []
  const { rows } = await db().query(`select id, kind, statement, quote, status from items where id = any($1)`, [ids])
  return rows
}

function reviewInput(c: Correction, items: any[], glossary: string) {
  return [
    `CORREÇÃO DO USUÁRIO: ${c.text}`, `(corrigiu o item: "${c.original}")`,
    ...(glossary ? ['', glossary] : []),
    '', 'ITENS PARA REAVALIAR:',
    ...items.map(i => `[${i.id}] (${i.kind}${i.status === 'confirmed' ? ', confirmado pelo usuário' : ''}) ${i.statement}${i.quote ? ` — trecho: "${i.quote}"` : ''}`),
  ].join('\n')
}

export async function estimateReview(id: string) {
  const c = await getCorrection(id)
  if (!c) throw createError({ statusCode: 404 })
  const items = await findAffected(c)
  const m = stageModels()
  const text = reviewInput(c, items, await glossaryBlock())
  const cost = items.length ? costOf(m.extract, { input: Math.ceil((REVIEW_SYSTEM.length + text.length) / 4) + 200, cachedInput: 0, output: items.length * 70 + 300 }) ?? 0 : 0
  return { items: items.length, cost, model: m.extract, sample: items.slice(0, 5).map(i => i.statement) }
}

export async function reviewAffected(id: string, step: (s: string) => void = () => {}) {
  const c = await getCorrection(id)
  if (!c) throw createError({ statusCode: 404 })
  step('procurando itens afetados')
  const items = await findAffected(c)
  if (!items.length) { c.candidates = []; c.proposals = []; await saveCorrection(c, 'correção: nenhum item afetado'); emit('correction.reviewed', { id, proposals: 0, candidates: 0 }); return c }
  step(`a IA está reavaliando ${items.length} item(ns)`)
  const { data, record } = await aiJson<{ proposals: Proposal[] }>({
    stage: 'extract', model: stageModels().extract, schemaName: 'correction_review', schema: REVIEW_SCHEMA,
    messages: [{ role: 'system', content: REVIEW_SYSTEM }, { role: 'user', content: reviewInput(c, items, await glossaryBlock()) }],
  })
  const valid = new Set(items.map(i => i.id))
  c.candidates = items.map(i => i.id)
  c.proposals = data.proposals.filter(p => valid.has(p.itemId) && p.action !== 'keep')
    .map(p => ({ ...p, statement: p.action === 'rewrite' ? p.statement : undefined, original: items.find(i => i.id === p.itemId)?.statement } as any))
  c.reviewCost = record.cost ?? 0
  await saveCorrection(c, `correção: ${c.proposals!.length} proposta(s)`)
  emit('correction.reviewed', { id, proposals: c.proposals!.length, candidates: items.length })
  return c
}

/** Aplica ou ignora uma proposta. */
export async function decideProposal(id: string, itemId: string, apply: boolean) {
  const c = await getCorrection(id)
  const p = c?.proposals?.find(x => x.itemId === itemId)
  if (!c || !p) throw createError({ statusCode: 404 })
  if (apply) {
    const { entry, item } = await itemFile(itemId)
    Object.assign(item, applyProposal(item, p, id))
    await saveEntry(entry, `${p.action === 'reject' ? 'descartado' : 'reescrito'} pela correção: ${item.statement.slice(0, 60)}`)
    await markPagesStale([itemId])
    emit('item.updated', { id: itemId })
  }
  p.decided = apply ? 'applied' : 'ignored'
  await saveCorrection(c, `correção: proposta ${apply ? 'aplicada' : 'ignorada'}`)
  return c
}

/** Páginas que citam itens mudados precisam ser revistas (a próxima atualização recebe o aviso). */
async function markPagesStale(ids: string[]) {
  for (const p of await listPages()) {
    const hit = ids.filter(id => p.sources.includes(id))
    if (!hit.length) continue
    const { entry } = await readEntry(`wiki/${p.slug}.md`)
    entry.extra = { ...entry.extra, corrected: [...new Set([...(entry.extra?.corrected ?? []), ...hit])] }
    await saveEntry(entry, `wiki: ${p.title} precisa refletir correção`)
  }
  emit('wiki.changed', {})
}

export const pendingProposals = async () => (await listCorrections()).reduce((n, c) => n + (c.proposals?.filter(p => !p.decided).length ?? 0), 0)
