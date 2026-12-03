import { reviewPolicy } from '../../../lib/review'

// Correção humana de um trecho da transcrição. text = null desfaz a correção.
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const { attachment, index, text } = await readBody<{ attachment: string, index: number, text: string | null }>(event)
  const { rows } = await db().query('select path from documents where id = $1', [id])
  if (!rows[0]) throw createError({ statusCode: 404 })
  const { entry } = await readEntry(rows[0].path)
  if (!entry.attachments.includes(attachment)) throw createError({ statusCode: 400, message: 'anexo não pertence à captura' })
  if (isExtracting(id)) throw createError({ statusCode: 409, message: 'captura em processamento' })
  const list = await correctSegment(attachment, Number(index), text)
  const policy = reviewPolicy(list)
  emit('transcript.corrected', { id, attachment, index, pending: policy.pending })
  return { list, policy }
})
