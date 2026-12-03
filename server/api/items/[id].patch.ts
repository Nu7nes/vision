// Confirmar/rejeitar um item: altera o arquivo de extração (fonte da verdade) e reindexa.
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const { status } = await readBody<{ status: string }>(event)
  if (!['auto', 'confirmed', 'rejected'].includes(status)) throw createError({ statusCode: 400 })
  const { rows } = await db().query(
    'select d.path from items i join documents d on d.id = i.document_id where i.id = $1', [id])
  if (!rows[0]) throw createError({ statusCode: 404 })
  const { entry } = await readEntry(rows[0].path)
  const item = entry.extra?.items?.find((i: any) => i.id === id)
  item.status = status
  await saveEntry(entry, `${status === 'confirmed' ? 'confirmado' : status === 'rejected' ? 'rejeitado' : 'reaberto'}: ${item.statement.slice(0, 60)}`)
  emit('item.updated', { id, status, captureId: entry.extra?.capture })
  return item
})
