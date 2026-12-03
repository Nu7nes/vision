import { promises as fs } from 'node:fs'
import path from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { parseChat, isNoise, chunkByDay, renderChunk, chatNameFromFile, isBlockedFile } from '../lib/whatsapp'

export interface ImportResult { chat: string, messages: number, newMessages: number, captures: string[], skippedFiles: string[] }

/** Importa um .zip (ou .txt) exportado do WhatsApp. Idempotente: mensagens já importadas são ignoradas. */
export async function importWhatsapp(filename: string, data: Buffer, opts: { extract?: boolean } = {}): Promise<ImportResult> {
  let txtName = filename
  let txt = ''
  const media = new Map<string, Uint8Array>()
  if (/\.zip$/i.test(filename)) {
    for (const [name, bytes] of Object.entries(unzipSync(new Uint8Array(data)))) {
      const base = path.basename(name)
      if (!base) continue
      if (/\.txt$/i.test(base) && (!txt || /^(_chat|Conversa do WhatsApp|WhatsApp Chat)/i.test(base))) { txt = strFromU8(bytes); txtName = base }
      else media.set(base, bytes)
    }
  } else {
    txt = data.toString('utf8')
  }
  if (!txt) throw createError({ statusCode: 400, message: 'não encontrei o .txt da conversa no arquivo' })

  const chat = chatNameFromFile(txtName)
  const all = parseChat(txt).filter(m => !isNoise(m))
  const { rows } = await db().query<{ hash: string }>('select hash from wa_messages where hash = any($1)', [all.map(m => m.hash)])
  const known = new Set(rows.map(r => r.hash))
  const fresh = all.filter(m => !known.has(m.hash))

  const skippedFiles = new Set<string>()
  const captures: string[] = []
  for (const chunk of chunkByDay(fresh)) {
    const first = chunk[0].ts
    const id = newId(first)
    const ym = `${first.getFullYear()}/${String(first.getMonth() + 1).padStart(2, '0')}`
    const attachments: string[] = []
    const mediaNote = new Map<string, string>()
    for (const m of chunk) {
      if (!m.attachment) continue
      if (isBlockedFile(m.attachment)) {
        if (!/^STK-/i.test(m.attachment)) skippedFiles.add(m.attachment)
        mediaNote.set(m.attachment, `[anexo omitido por segurança: ${m.attachment}]`)
        continue
      }
      const bytes = media.get(m.attachment)
      if (!bytes) { mediaNote.set(m.attachment, `[anexo não incluído no export: ${m.attachment}]`); continue }
      const rel = `attachments/${ym}/${id}/${safeName(m.attachment)}`
      const abs = resolveInVault(rel)
      await fs.mkdir(path.dirname(abs), { recursive: true })
      await fs.writeFile(abs, bytes)
      attachments.push(rel)
    }
    const entry: Entry = {
      id, type: 'raw', title: `${chat} · ${first.toLocaleDateString('pt-BR')}`, source: 'whatsapp', tags: [],
      created: first.toISOString(), attachments, body: renderChunk(chunk, mediaNote),
      path: `inbox/${ym}/${id}.md`,
      extra: { whatsapp: { chat, messages: chunk.map(m => m.hash) } },
    }
    await saveEntry(entry, `whatsapp: ${entry.title}`)
    if (opts.extract) queueExtraction(entry)
    captures.push(id)
  }
  return { chat, messages: all.length, newMessages: fresh.length, captures, skippedFiles: [...skippedFiles] }
}
