import { reviewPolicy } from '../../lib/review'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const { rows } = await db().query('select id, path from documents where id = any($1)', [[id, extractionId(id)]])
  const cap = rows.find(r => r.id === id)
  if (!cap) throw createError({ statusCode: 404, message: 'não encontrado' })
  const { entry } = await readEntry(cap.path) // sempre lê do arquivo (fonte da verdade)
  const x = rows.find(r => r.id === extractionId(id))
  const extraction = x ? (await readEntry(x.path)).entry : null
  const derived: Record<string, string> = {}
  const versions: Record<string, Awaited<ReturnType<typeof transcriptVersions>>> = {}
  const segments: Record<string, { list: any[], policy: ReturnType<typeof reviewPolicy> }> = {}
  for (const a of entry.attachments) {
    const t = await readDerived(a)
    if (t) derived[a] = t
    const v = await transcriptVersions(a)
    if (v.length) versions[a] = v
    const sg = await readSegments(a)
    if (sg) segments[a] = { list: sg, policy: reviewPolicy(sg) }
  }
  const { rows: calls } = await db().query(
    `select id, ts, stage, model, requested_model, downgraded, budget_note, input_tokens, cached_tokens, output_tokens,
            reasoning_tokens, audio_seconds, cost, ms, status, error, rationale
     from ai_calls where capture_id = $1 order by ts desc`, [id])
  return { ...entry, extraction, derived, versions, segments, calls, extracting: isExtracting(id), aiEnabled: aiEnabled() }
})
