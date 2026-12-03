import { createHash } from 'node:crypto'

export interface WaMessage {
  ts: Date
  author: string | null // null = mensagem do sistema
  text: string
  attachment?: string
  hash: string
}

const ANDROID = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? - (.*)$/
const IOS = /^\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\] (.*)$/
const ATTACH_ANDROID = /^(.+?) \((?:arquivo anexado|file attached)\)$/
const ATTACH_IOS = /^<(?:anexado|attached): (.+?)>$/
const INVISIBLE = /[‎‏‪-‮﻿]/g
const EDITED = /\s*<(?:Mensagem editada|This message was edited)>$/
const BLOCKED = /\.(env|pem|key|p12|pfx|kdbx)$|^STK-.*\.webp$/i

const sha16 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

export function parseChat(raw: string): WaMessage[] {
  const out: Omit<WaMessage, 'hash'>[] = []
  for (const line0 of raw.replace(/\r/g, '').split('\n')) {
    const line = line0.replace(INVISIBLE, '')
    const m = line.match(ANDROID) || line.match(IOS)
    if (!m) {
      if (out.length) out[out.length - 1].text += '\n' + line
      continue
    }
    const [, d, mo, y, h, mi, s, rest] = m
    const year = y.length === 2 ? 2000 + Number(y) : Number(y)
    const ts = new Date(year, Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0))
    const am = rest.match(/^([^:]{1,80}): ([\s\S]*)$/)
    out.push(am ? { ts, author: am[1].trim(), text: am[2] } : { ts, author: null, text: rest })
  }
  return out.map((msg) => {
    let text = msg.text.trim().replace(EDITED, '')
    let attachment: string | undefined
    const lines = text.split('\n')
    const a = lines[0].match(ATTACH_ANDROID) || lines[0].match(ATTACH_IOS)
    if (a) {
      attachment = a[1].trim()
      text = lines.slice(1).filter(l => l.trim() !== attachment).join('\n').trim()
    }
    const hash = sha16(`${msg.ts.toISOString()}|${msg.author}|${attachment ?? ''}|${text}`)
    return { ...msg, text, attachment, hash }
  })
}

export const isNoise = (m: WaMessage) =>
  m.author === null
  || (!m.attachment && /^(<Mídia oculta>|<Media omitted>|Mensagem apagada|Esta mensagem foi apagada|This message was deleted|Você apagou esta mensagem)$/.test(m.text))
  || (m.attachment != null && /^STK-/.test(m.attachment) && !m.text)

export const isBlockedFile = (name: string) => BLOCKED.test(name)

/** Agrupa por dia; dias muito longos são quebrados. */
export function chunkByDay(msgs: WaMessage[], maxChars = 15_000) {
  const chunks: WaMessage[][] = []
  let cur: WaMessage[] = []
  let size = 0
  let day = ''
  for (const m of msgs) {
    const d = m.ts.toDateString()
    const len = m.text.length + 40
    if (cur.length && (d !== day || size + len > maxChars)) { chunks.push(cur); cur = []; size = 0 }
    cur.push(m); size += len; day = d
  }
  if (cur.length) chunks.push(cur)
  return chunks
}

const pad = (n: number) => String(n).padStart(2, '0')

export function renderChunk(msgs: WaMessage[], mediaNote: Map<string, string>) {
  return msgs.map((m) => {
    const parts = [`[${pad(m.ts.getHours())}:${pad(m.ts.getMinutes())}] ${m.author}:`]
    if (m.attachment) parts.push(mediaNote.get(m.attachment) ?? `[anexo: ${m.attachment}]`)
    if (m.text) parts.push(m.text)
    return parts.join(' ')
  }).join('\n')
}

export function chatNameFromFile(file: string) {
  return file.replace(/\.(txt|zip)$/i, '')
    .replace(/^(Conversa do WhatsApp com|WhatsApp Chat with|WhatsApp Chat -|_chat)\s*/i, '')
    .trim() || 'WhatsApp'
}
