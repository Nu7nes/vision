// Coloca a captura na fila; o progresso chega ao front por eventos (job.started/step/done/failed).
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada (AI_API_KEY)' })
  const id = getRouterParam(event, 'id')!
  const { rows } = await db().query('select path from documents where id = $1', [id])
  if (!rows[0]) throw createError({ statusCode: 404 })
  resumeQueue()
  queueExtraction((await readEntry(rows[0].path)).entry)
  return { queued: true }
})
