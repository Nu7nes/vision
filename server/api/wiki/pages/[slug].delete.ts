// Descartar página (proposta ou não). O histórico fica no git do vault.
export default defineEventHandler(async (event) => {
  await deletePage(getRouterParam(event, 'slug')!)
  emit('wiki.changed', {})
  return { ok: true }
})
