import { TRANSCRIBE_MODELS } from '../../../lib/transcription'
import { audioCostOf } from '../../../lib/pricing'

// Retranscreve um áudio com outro modelo (a versão atual é guardada para comparação) e reprocessa a captura.
// dryRun: só devolve a estimativa de custo.
export default defineEventHandler(async (event) => {
  if (!aiEnabled()) throw createError({ statusCode: 400, message: 'IA não configurada' })
  const id = getRouterParam(event, 'id')!
  const { attachment, model, dryRun } = await readBody<{ attachment: string, model: string, dryRun?: boolean }>(event)
  if (!TRANSCRIBE_MODELS.some(m => m.id === model)) throw createError({ statusCode: 400, message: 'modelo inválido' })
  const { rows } = await db().query('select path from documents where id = $1', [id])
  if (!rows[0]) throw createError({ statusCode: 404 })
  const { entry } = await readEntry(rows[0].path)
  if (!entry.attachments.includes(attachment)) throw createError({ statusCode: 400, message: 'anexo não pertence à captura' })

  const seconds = await probeSeconds(resolveInVault(attachment))
  const transcribe = audioCostOf(model, seconds) ?? 0
  const extract = 0.005 // extração de uma transcrição desse porte (aprox.)
  if (dryRun) return { seconds, transcribe, extract, total: transcribe + extract }

  if (isExtracting(id)) throw createError({ statusCode: 409, message: 'esta captura já está sendo processada' })
  await prepareRetranscribe(attachment, model)
  resumeQueue()
  queueExtraction(entry)
  return { queued: true }
})
