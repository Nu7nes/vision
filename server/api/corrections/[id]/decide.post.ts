// Aplicar ou ignorar uma proposta: { itemId, apply }
export default defineEventHandler(async (event) => {
  const { itemId, apply } = await readBody<{ itemId: string, apply: boolean }>(event)
  return decideProposal(getRouterParam(event, 'id')!, itemId, !!apply)
})
