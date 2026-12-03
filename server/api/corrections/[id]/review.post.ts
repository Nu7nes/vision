// Reavaliar itens afetados por uma correção. { dryRun: true } só estima (não gasta).
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const body = await readBody<{ dryRun?: boolean }>(event).catch(() => null)
  if (body?.dryRun) return estimateReview(id)
  const c = await getCorrection(id)
  return runTask({ id: `review-${id}`, title: `Reavaliando: ${c?.text.slice(0, 50) ?? id}`, to: '/corrections' },
    step => reviewAffected(id, step),
    r => `${r.candidates?.length ?? 0} reavaliado(s) · ${r.proposals?.length ?? 0} proposta(s)`)
})
