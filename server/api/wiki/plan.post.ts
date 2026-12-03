// Propor estrutura da wiki. { dryRun: true } só estima o custo (sempre confirmar antes de gastar).
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada' })
  const { dryRun } = await readBody<{ dryRun?: boolean }>(event).catch(() => ({} as any)) ?? {}
  if (dryRun) return estimatePlan()
  return planWiki()
})
