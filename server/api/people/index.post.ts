export default defineEventHandler(async (event) => {
  const body = await readBody<{ id?: string, name: string, aliases?: string[], role?: string, me?: boolean, notes?: string }>(event)
  if (!body?.name?.trim()) throw createError({ statusCode: 400, message: 'nome obrigatório' })
  return savePerson(body)
})
