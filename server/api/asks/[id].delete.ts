// Apagar uma conversa (o histórico fica no git do vault).
export default defineEventHandler(async (event) => { await deleteSession(getRouterParam(event, 'id')!); return { ok: true } })
