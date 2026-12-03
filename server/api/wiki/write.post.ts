// Escrever (ou reescrever) páginas. { slugs, dryRun } — dryRun só estima.
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada' })
  const body = await readBody<{ slugs?: string[], stale?: boolean, dryRun?: boolean }>(event)
  const slugs = body.stale ? await stalePages() : body.slugs ?? []
  const dryRun = body.dryRun
  if (!slugs.length) throw createError({ statusCode: 400, message: 'nenhuma página para escrever' })
  if (dryRun) return estimatePages(slugs)
  queueWrite(slugs)
  return { queued: slugs.length }
})
