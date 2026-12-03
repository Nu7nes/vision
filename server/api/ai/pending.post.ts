// Coloca na fila capturas não processadas: todas, as N mais antigas (limit) ou uma lista (ids).
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada' })
  const { limit, ids } = await readBody<{ limit?: number, ids?: string[] }>(event).catch(() => ({} as any)) ?? {}
  const { rows } = await db().query(
    `select d.id, d.path from documents d
     where d.type = 'raw' and not exists (select 1 from documents x where x.id = d.id || '.x')
     ${ids?.length ? 'and d.id = any($1)' : ''}
     order by d.created_at`, ids?.length ? [ids] : [])
  resumeQueue()
  // ignora o que já está na fila: "Processar 5" duas vezes enfileira 10, não 5
  const picked = rows.filter(r => !isExtracting(r.id)).slice(0, limit || undefined)
  for (const r of picked) queueExtraction((await readEntry(r.path)).entry)
  return { queued: picked.length }
})
