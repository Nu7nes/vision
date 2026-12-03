// Classifica itens antigos (extraídos antes de existir "category") em lotes baratos.
// Grava nos arquivos de extração (fonte da verdade); não mexe no que você já confirmou/rejeitou.
import { CATEGORIES, FOCUS_RULES, relevanceOf, classifyBatches, acceptClassified } from '../lib/relevance'
import { costOf } from '../lib/pricing'

const SYSTEM = `Você classifica itens de conhecimento extraídos das conversas de um desenvolvedor que está assumindo o setor de logística de uma empresa de varejo.
${FOCUS_RULES}
Responda com a categoria de CADA item recebido, usando o id exato.
rationale: 1-2 frases sobre o critério usado nos casos duvidosos.`

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items', 'rationale'],
  properties: {
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'category'],
      properties: { id: { type: 'string' }, category: { type: 'string', enum: CATEGORIES } } } },
    rationale: { type: 'string' },
  },
}

async function unclassified() {
  const { rows } = await db().query<{ id: string, kind: string, statement: string, path: string }>(
    `select i.id, i.kind, i.statement, d.path from items i join documents d on d.id = i.document_id
     where i.category is null order by i.created_at`)
  return rows
}

const line = (r: { id: string, kind: string, statement: string }) => `[${r.id}] (${r.kind}) ${r.statement}`

export async function estimateClassify() {
  const rows = await unclassified()
  const m = stageModels()
  const batches = classifyBatches(rows)
  const cost = batches.reduce((s, b) => s + (costOf(m.extract, {
    input: Math.ceil((SYSTEM.length + b.map(line).join('\n').length) / 4) + 200, cachedInput: 0, output: b.length * 25 + 600,
  }) ?? 0), 0)
  return { model: m.extract, items: rows.length, batches: batches.length, cost }
}

export async function classifyOld() {
  const rows = await unclassified()
  let done = 0
  let irrelevant = 0
  let cost = 0
  for (const batch of classifyBatches(rows)) {
    const { data, record } = await aiJson<{ items: { id: string, category: string }[], rationale: string }>({
      stage: 'extract', model: stageModels().extract, schemaName: 'classify', schema: SCHEMA,
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: batch.map(line).join('\n') }],
    })
    cost += record.cost ?? 0
    const got = new Map(acceptClassified(batch.map(b => b.id), data.items).map(c => [c.id, c.category]))
    // agrupa por arquivo de extração
    const byPath = new Map<string, string[]>()
    for (const r of batch) if (got.has(r.id)) byPath.set(r.path, [...(byPath.get(r.path) ?? []), r.id])
    for (const [p, ids] of byPath) {
      const { entry } = await readEntry(p)
      for (const it of entry.extra?.items ?? []) {
        if (!ids.includes(it.id)) continue
        it.category = got.get(it.id)
        it.relevance = relevanceOf(it.category)
        if (it.relevance === 'irrelevante') irrelevant++
        done++
      }
      await saveEntry(entry, `classificação: ${entry.title ?? entry.id}`)
    }
    emit('classify.progress', { done, total: rows.length })
  }
  emit('classify.done', { done, irrelevant, cost })
  return { done, irrelevant, cost }
}
