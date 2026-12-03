export default defineEventHandler(async (event) => {
  const q = String(getQuery(event).q ?? '').trim()
  if (!q) return []
  const { rows } = await db().query(
    `with query as (select websearch_to_tsquery('portuguese', immutable_unaccent($1)) as tq,
                           '%' || immutable_unaccent($1) || '%' as like)
     select d.id, d.type, d.title, d.source, d.tags, d.created_at,
            ts_rank(d.tsv, query.tq) as rank,
            ts_headline('portuguese', d.body, query.tq,
              'StartSel=«, StopSel=», MaxWords=40, MinWords=15, MaxFragments=3, FragmentDelimiter= … ') as headline
     from documents d, query
     where d.tsv @@ query.tq
        or immutable_unaccent(d.body) ilike query.like
        or immutable_unaccent(coalesce(d.title, '')) ilike query.like
        or lower($1) = any(d.tags)
     order by rank desc, d.created_at desc
     limit 50`, [q])
  return rows
})
