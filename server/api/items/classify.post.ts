// Classificar itens antigos por relevância. { dryRun: true } só estima (sempre confirmar antes de gastar).
let running = false
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada' })
  const { dryRun } = await readBody<{ dryRun?: boolean }>(event).catch(() => ({} as any)) ?? {}
  if (dryRun) return estimateClassify()
  if (running) throw createError({ statusCode: 409, message: 'classificação já em andamento' })
  running = true
  classifyOld().catch(e => emit('classify.failed', { error: e.message })).finally(() => { running = false })
  return { started: true }
})
