// Uma conversa completa.
export default defineEventHandler(async (event) => {
  const s = await readSession(getRouterParam(event, 'id')!)
  if (!s) throw createError({ statusCode: 404 })
  return s
})
