// Mudar o status de vários itens (ex.: descartar todos os irrelevantes da tela).
export default defineEventHandler(async (event) => {
  const { ids, status } = await readBody<{ ids: string[], status: string }>(event)
  if (!['auto', 'confirmed', 'rejected'].includes(status) || !ids?.length) throw createError({ statusCode: 400 })
  const { rows } = await db().query('select i.id, d.path from items i join documents d on d.id = i.document_id where i.id = any($1)', [ids])
  const byPath = new Map<string, Set<string>>()
  for (const r of rows) byPath.set(r.path, (byPath.get(r.path) ?? new Set()).add(r.id))
  for (const [p, set] of byPath) {
    const { entry } = await readEntry(p)
    for (const it of entry.extra?.items ?? []) if (set.has(it.id)) it.status = status
    await saveEntry(entry, `${status === 'rejected' ? 'descartados' : 'atualizados'} ${set.size} item(ns): ${entry.title ?? entry.id}`)
  }
  emit('item.updated', { status, count: rows.length })
  return { updated: rows.length }
})
