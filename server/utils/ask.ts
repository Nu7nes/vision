// Perguntar à base: a IA responde só com o que existe nos itens extraídos, citando cada frase.
import { fuseRankings, itemText, toVector, ASK_SYSTEM, sessionContext, retrievalQuery, carriedIds, sessionBody, type Turn } from '../lib/ask'
import { checkCitations } from '../lib/wiki'
import { costOf } from '../lib/pricing'

// itens que valem para responder: não rejeitados e não cotidiano (a menos que você tenha resgatado)
export const USABLE = `i.status not in ('rejected', 'corrected') and (coalesce(i.relevance, 'relevante') <> 'irrelevante' or i.status = 'confirmed')`

/** Itens sem embedding (ou com texto alterado). */
export async function missingVectors() {
  const { rows } = await db().query(
    `select i.id, i.statement, i.quote, i.category, md5(i.statement || coalesce(i.quote, '') || coalesce(i.category, '')) as hash
     from items i left join item_vectors v on v.item_id = i.id
     where ${USABLE} and (v.item_id is null or v.hash <> md5(i.statement || coalesce(i.quote, '') || coalesce(i.category, '')))`)
  return rows as { id: string, statement: string, quote: string | null, category: string | null, hash: string }[]
}

export async function syncVectors() {
  const rows = await missingVectors()
  const model = stageModels().embed
  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200)
    const vecs = await aiEmbed(batch.map(itemText))
    for (const [j, r] of batch.entries()) {
      await db().query(
        `insert into item_vectors (item_id, hash, model, embedding) values ($1,$2,$3,$4)
         on conflict (item_id) do update set hash = $2, model = $3, embedding = $4`, [r.id, r.hash, model, toVector(vecs[j])])
    }
  }
  return rows.length
}

/** Custo de uma pergunta: indexar o que falta + embedding da pergunta + resposta. */
export async function estimateAsk() {
  const missing = await missingVectors()
  const m = stageModels()
  const embed = costOf(m.embed, { input: missing.reduce((s, r) => s + itemText(r).length / 4, 0) + 50, cachedInput: 0, output: 0 }) ?? 0
  const answer = costOf(m.extract, { input: 4500, cachedInput: 0, output: 900 }) ?? 0
  return { model: m.extract, perQuestion: answer, indexing: embed, toIndex: missing.length }
}

interface Hit { id: string, capture_id: string, kind: string, statement: string, quote: string | null, category: string | null, created_at: string, title: string | null }

async function retrieve(q: string): Promise<Hit[]> {
  const [vec] = await aiEmbed([q])
  const semantic = await db().query(
    `select i.id from item_vectors v join items i on i.id = v.item_id where ${USABLE}
     order by v.embedding <=> $1 limit 40`, [toVector(vec)])
  const text = await db().query(
    `select i.id from items i, websearch_to_tsquery('portuguese', immutable_unaccent($1)) tq
     where ${USABLE} and to_tsvector('portuguese', immutable_unaccent(i.statement || ' ' || coalesce(i.quote, ''))) @@ tq
     order by ts_rank(to_tsvector('portuguese', immutable_unaccent(i.statement || ' ' || coalesce(i.quote, ''))), tq) desc limit 20`, [q])
  const ids = fuseRankings([semantic.rows.map(r => r.id), text.rows.map(r => r.id)], 60, 30)
  if (!ids.length) return []
  const { rows } = await db().query(
    `select i.id, i.capture_id, i.kind, i.statement, i.quote, i.category, i.created_at, d.title
     from items i join documents d on d.id = i.document_id where i.id = any($1)`, [ids])
  const byId = new Map(rows.map(r => [r.id, r]))
  return ids.map(id => byId.get(id)).filter(Boolean) as Hit[]
}

const KIND = { fact: 'fato', inference: 'inferência', question: 'pergunta em aberto' } as Record<string, string>

async function hitsById(ids: string[]): Promise<Hit[]> {
  if (!ids.length) return []
  const { rows } = await db().query(
    `select i.id, i.capture_id, i.kind, i.statement, i.quote, i.category, i.created_at, d.title
     from items i join documents d on d.id = i.document_id where i.id = any($1) and ${USABLE}`, [ids])
  return rows
}

/** Pergunta dentro de uma sessão (nova se sessionId vazio). Contexto: últimas trocas; fonte: só os itens. */
export async function ask(q: string, sessionId?: string) {
  const t0 = Date.now()
  const session = sessionId ? await getSession(sessionId) : null
  if (sessionId && !session) throw createError({ statusCode: 404, message: 'conversa não encontrada' })
  const turns: Turn[] = session?.turns ?? []
  await syncVectors()
  // busca com a pergunta anterior + itens já citados na conversa (para "e isso?", "quem cuida dele?")
  const found0 = await retrieve(retrievalQuery(turns, q))
  const carried = (await hitsById(carriedIds(turns))).filter(h => !found0.some(f => f.id === h.id))
  const hits = [...found0, ...carried]
  const people = await listPeople()
  const context = [
    'PESSOAS (nome principal ← como aparecem):', ...people.map(p => `- ${p.name}${p.aliases.length ? ` ← ${p.aliases.join(', ')}` : ''}`),
    ...(turns.length ? ['', 'CONVERSA ATÉ AQUI (só para entender a pergunta; NÃO é fonte):', sessionContext(turns)] : []),
    '', `PERGUNTA: ${q}`, '', 'ITENS:',
    ...(hits.length ? hits.map(h => `[${h.id}] (${KIND[h.kind]}, ${h.created_at.toString().slice(0, 10)}) ${h.statement}`) : ['(nenhum item encontrado)']),
  ].join('\n')
  const { data, record } = await aiJson<{ found: boolean, answer: string, rationale: string }>({
    stage: 'chat', model: stageModels().extract, schemaName: 'answer',
    schema: { type: 'object', additionalProperties: false, required: ['found', 'answer', 'rationale'],
      properties: { found: { type: 'boolean' }, answer: { type: 'string' }, rationale: { type: 'string' } } },
    messages: [{ role: 'system', content: [ASK_SYSTEM, await glossaryBlock()].filter(Boolean).join('\n\n') }, { role: 'user', content: context }],
  })
  const check = checkCitations(data.answer, new Set(hits.map(h => h.id)))
  // resposta "encontrada" sem nenhuma citação válida não é confiável
  const found = data.found && check.cited.length > 0
  const cited = new Set(check.cited)
  const { rows: spent } = await db().query(`select coalesce(sum(cost),0)::float c from ai_calls where ts >= $1 and stage in ('embed','chat')`, [new Date(t0).toISOString()])
  const turn: Turn = {
    q, found, answer: found ? check.markdown : data.answer.replace(/\[\^[^\]]+\]/g, ''),
    // guarda os itens como estavam (a resposta continua legível mesmo se o item mudar)
    citations: Object.fromEntries(hits.filter(h => cited.has(h.id)).map(h => [h.id, h])),
    related: found0.filter(h => !cited.has(h.id)).slice(0, 6),
    uncited: check.uncited, auditId: record.id, cost: spent[0].c, ms: Date.now() - t0, at: new Date().toISOString(),
  }
  const saved = await saveSession(session?.id, [...turns, turn])
  return { session: saved.id, turn }
}

// ---------- sessões: vault/asks/AAAA/MM/<id>.md (fonte da verdade, versionado) ----------
interface Session { id: string, title: string, created: string, updated: string, turns: Turn[], path: string }

function toSession(e: Entry): Session {
  const x = e.extra ?? {}
  // formato antigo (uma pergunta por arquivo) vira sessão de uma troca
  const turns: Turn[] = x.turns ?? [{ q: e.title ?? '', answer: e.body, found: !!x.found, citations: x.citations ?? {}, related: x.related ?? [],
    uncited: x.uncited ?? 0, cost: x.cost ?? 0, ms: x.ms ?? 0, at: e.created, auditId: x.auditId }]
  return { id: e.id, title: e.title ?? turns[0]?.q ?? '', created: e.created, updated: x.updated ?? turns.at(-1)?.at ?? e.created, turns, path: e.path }
}

async function getSession(id: string) {
  const { rows } = await db().query(`select path from documents where id = $1 and type = 'ask'`, [id])
  return rows[0] ? toSession((await readEntry(rows[0].path)).entry) : null
}
export const readSession = getSession

async function saveSession(id: string | undefined, turns: Turn[]) {
  const old = id ? await getSession(id) : null
  const created = old?.created ?? turns[0].at
  const sid = old?.id ?? `ask-${newId()}`
  const path = old?.path ?? `asks/${created.slice(0, 7).replace('-', '/')}/${sid}.md`
  await saveEntry({
    id: sid, type: 'ask', title: turns[0].q, tags: ['conversa'], created, attachments: [], body: sessionBody(turns), path,
    extra: { updated: turns.at(-1)!.at, turns },
  }, `conversa: ${turns.at(-1)!.q.slice(0, 60)}`)
  return { id: sid }
}

/** Lista de conversas (mais recentes primeiro), sem o conteúdo. */
export async function listSessions(limit = 50) {
  const { rows } = await db().query(`select path from documents where type = 'ask'`)
  const all = await Promise.all(rows.map(async ({ path }) => toSession((await readEntry(path)).entry)))
  return all.sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, limit)
    .map(s => ({ id: s.id, title: s.title, updated: s.updated, turns: s.turns.length, found: s.turns.every(t => t.found) }))
}

export async function deleteSession(id: string) {
  const s = await getSession(id)
  if (!s) return
  await (await import('node:fs')).promises.rm(resolveInVault(s.path), { force: true })
  await db().query('delete from documents where id = $1', [id])
  scheduleCommit(`conversa apagada: ${s.title.slice(0, 60)}`)
}
