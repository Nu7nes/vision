// Pendências para os contadores do menu (barato: duas contagens).
export default defineEventHandler(async () => {
  const { rows } = await db().query(`
    select
      count(*) filter (where status = 'auto' and kind in ('inference', 'question') and coalesce(relevance, 'relevante') <> 'irrelevante') as review,
      count(*) filter (where status = 'auto' and relevance = 'irrelevante') as irrelevant,
      count(*) filter (where status = 'auto' and kind = 'inference' and coalesce(relevance, 'relevante') <> 'irrelevante') as inference,
      count(*) filter (where status = 'auto' and kind = 'question' and coalesce(relevance, 'relevante') <> 'irrelevante') as question
    from items`)
  const { rows: wiki } = await db().query(`select path from documents where type = 'wiki'`)
  let drafts = 0
  for (const r of wiki) if ((await readEntry(r.path)).entry.extra?.status === 'draft') drafts++
  return { inference: Number(rows[0].inference), question: Number(rows[0].question), review: Number(rows[0].review), irrelevant: Number(rows[0].irrelevant), drafts, proposals: await pendingProposals() }
})
