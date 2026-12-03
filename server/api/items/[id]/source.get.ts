// Fonte de um item, para o painel lateral: o item, a captura e o trecho original com o entorno.
import { quoteContext } from '../../../lib/quotes'
import { documentKind } from '../../../lib/documents'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const { rows } = await db().query(
    `select i.*, d.title as extraction_title, c.path as capture_path, c.title as capture_title, c.source, c.created_at as capture_created
     from items i join documents d on d.id = i.document_id left join documents c on c.id = i.capture_id where i.id = $1`, [id])
  const it = rows[0]
  if (!it) throw createError({ statusCode: 404, message: 'item não encontrado' })

  let context: ReturnType<typeof quoteContext> = null
  let where: string | null = null // em qual arquivo a citação está
  let attachment: string | null = null
  if (it.quote && it.capture_path) {
    const { entry } = await readEntry(it.capture_path)
    context = quoteContext(entry.body, it.quote)
    if (!context) {
      for (const a of entry.attachments) {
        const kind = documentKind(a)
        if (kind === 'image' || kind === 'other') continue
        const text = await readDerived(a)
        if (text && (context = quoteContext(text, it.quote))) { where = a.split('/').pop()!; attachment = a; break }
      }
    }
  }
  // de que trecho do áudio veio (para ouvir ali mesmo)
  let audio: { src: string, start: number, end: number } | null = null
  if (attachment && documentKind(attachment) === 'audio' && context) {
    const segs = await readSegments(attachment)
    const line = context.match[0]
    const seg = segs?.find(s => (s.corrected ?? s.text).includes(line.slice(0, 60)))
    if (seg) audio = { src: `/api/files/${attachment}`, start: seg.start, end: seg.end }
  }
  return {
    item: { id: it.id, kind: it.kind, statement: it.statement, quote: it.quote, category: it.category, status: it.status,
      confidence: it.confidence, reasoning: it.reasoning, created_at: it.created_at },
    capture: { id: it.capture_id, title: it.capture_title ?? it.extraction_title, source: it.source, created_at: it.capture_created },
    context, where, audio,
  }
})
