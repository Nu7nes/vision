// Criar/editar termo do glossário: { id?, term, meaning }
export default defineEventHandler(async (event) => {
  const b = await readBody<{ id?: string, term: string, meaning: string }>(event)
  if (!b.term?.trim() || !b.meaning?.trim()) throw createError({ statusCode: 400, message: 'termo e significado são obrigatórios' })
  return upsertTerm(b)
})
