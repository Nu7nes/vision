import { promises as fs } from 'node:fs'
import path from 'node:path'
import { isAudio } from '../../lib/audio'

export default defineEventHandler(async (event) => {
  const parts = await readMultipartFormData(event) ?? []
  const field = (n: string) => parts.find(p => p.name === n && !p.filename)?.data.toString('utf8').trim() ?? ''
  const files = parts.filter(p => p.name === 'files' && p.filename && p.data.length)

  const body = field('text')
  if (!body && !files.length) throw createError({ statusCode: 400, message: 'nada para salvar' })

  const now = new Date()
  const id = newId(now)
  const ym = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`

  const attachments: string[] = []
  for (const f of files) {
    const rel = `attachments/${ym}/${id}/${safeName(f.filename!)}`
    const abs = resolveInVault(rel)
    await fs.mkdir(path.dirname(abs), { recursive: true })
    await fs.writeFile(abs, f.data)
    // áudio pesado vira Opus 24 kbps; o original vai para vault/.originals/ (fora do git)
    attachments.push(isAudio(rel) ? await compactAudio(rel) : rel)
  }

  const entry: Entry = {
    id,
    type: 'raw',
    title: field('title') || undefined,
    source: field('source') || undefined,
    tags: field('tags').split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
    created: now.toISOString(),
    attachments,
    body,
    path: `inbox/${ym}/${id}.md`,
  }
  await saveEntry(entry, `captura: ${entry.title || body.slice(0, 60).replace(/\s+/g, ' ') || id}`)
  emit('capture.created', { id, title: entry.title || body.slice(0, 60) })
  // extract=false: usuário optou por salvar sem processar (ex.: custo estimado alto)
  if (field('extract') !== 'false') queueExtraction(entry)
  return { id }
})
