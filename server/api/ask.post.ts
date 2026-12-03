// Perguntar à base, dentro de uma conversa (session) ou abrindo uma nova.
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada' })
  const { q, session } = await readBody<{ q: string, session?: string }>(event)
  if (!q?.trim()) throw createError({ statusCode: 400, message: 'pergunta vazia' })
  return ask(q.trim().slice(0, 500), session || undefined)
})
