export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const params: unknown[] = []
  const where: string[] = []
  if (q.capture) { params.push(q.capture); where.push(`c.capture_id = $${params.length}`) }
  if (q.stage) { params.push(q.stage); where.push(`c.stage = $${params.length}`) }
  params.push(Math.min(Number(q.limit) || 100, 500))
  const { rows } = await db().query(
    `select c.*, d.title as capture_title from ai_calls c left join documents d on d.id = c.capture_id
     ${where.length ? 'where ' + where.join(' and ') : ''} order by c.ts desc limit $${params.length}`, params)
  return rows
})
