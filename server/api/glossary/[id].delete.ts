export default defineEventHandler(async (event) => { await removeTerm(getRouterParam(event, 'id')!); return { ok: true } })
