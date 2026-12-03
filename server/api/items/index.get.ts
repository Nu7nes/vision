export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const where: string[] = []
  const params: unknown[] = []
  if (q.kind) { params.push(q.kind); where.push(`i.kind = $${params.length}`) }
  // irrelevantes (cotidiano) ficam numa área própria até você confirmar
  if (q.relevance === 'irrelevante') where.push(`i.relevance = 'irrelevante'`)
  else where.push(`(coalesce(i.relevance, 'relevante') <> 'irrelevante' or i.status = 'confirmed')`)
  if (q.status) { params.push(q.status); where.push(`i.status = $${params.length}`) }
  const { rows } = await db().query(
    `select i.*, d.title as extraction_title from items i join documents d on d.id = i.document_id
     ${where.length ? 'where ' + where.join(' and ') : ''}
     order by i.created_at desc limit 200`, params)
  return rows
})
