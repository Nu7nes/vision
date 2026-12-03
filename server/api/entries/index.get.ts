export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const limit = Math.min(Number(q.limit) || 30, 200)
  const offset = Number(q.offset) || 0
  // capturas, com título/tópicos da extração quando houver
  const { rows } = await db().query(
    `select d.id, d.type, coalesce(d.title, x.title) as title, d.source, d.tags, d.created_at,
            left(d.body, 280) as preview, x.tags as topics, (x.id is not null) as extracted
     from documents d left join documents x on x.id = d.id || '.x'
     where d.type = 'raw'
     order by d.created_at desc limit $1 offset $2`, [limit, offset])
  return rows
})
