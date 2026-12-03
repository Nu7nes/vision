export default defineEventHandler(async (event) => {
  await deletePerson(getRouterParam(event, 'id')!)
  return { ok: true }
})
