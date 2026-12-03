// Corrigir um item: { text, term?, meaning? } — term+meaning entram no glossário (vale para toda a IA)
export default defineEventHandler(async (event) => {
  const body = await readBody<{ text: string, term?: string, meaning?: string }>(event)
  return correctItem(getRouterParam(event, 'id')!, body)
})
