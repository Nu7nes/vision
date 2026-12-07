import { createReadStream, promises as fs } from 'node:fs'
import { parseRange, mimeOf } from '../../lib/range'

// Serve anexos do vault, com suporte a Range (o player de áudio precisa para pular para um trecho).
export default defineEventHandler(async (event) => {
  const rel = getRouterParam(event, 'path') ?? ''
  if (!rel.startsWith('attachments/')) throw createError({ statusCode: 403 })
  // prévia de áudio: o original (melhor qualidade) se ainda existir; senão o Opus guardado. ?compact=1 força o Opus.
  const orig = getQuery(event).compact ? null : await findOriginal(rel)
  const served = orig ?? rel
  const abs = resolveInVault(served)
  let size: number
  try { size = (await fs.stat(abs)).size } catch { throw createError({ statusCode: 404 }) }
  setHeader(event, 'Content-Type', mimeOf(served))
  setHeader(event, 'Accept-Ranges', 'bytes')
  const range = parseRange(getHeader(event, 'range'), size)
  if (range === 'invalid') {
    setHeader(event, 'Content-Range', `bytes */${size}`)
    throw createError({ statusCode: 416 })
  }
  if (!range) {
    setHeader(event, 'Content-Length', size)
    return sendStream(event, createReadStream(abs))
  }
  setResponseStatus(event, 206)
  setHeader(event, 'Content-Range', `bytes ${range.start}-${range.end}/${size}`)
  setHeader(event, 'Content-Length', range.end - range.start + 1)
  return sendStream(event, createReadStream(abs, { start: range.start, end: range.end }))
})
