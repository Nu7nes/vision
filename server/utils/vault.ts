import { promises as fs, type Dirent } from 'node:fs'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import matter from 'gray-matter'

export interface Entry {
  id: string
  type: string            // raw (captura bruta) | note | fact | inference ... (futuro)
  title?: string
  source?: string         // whatsapp | reuniao | manual | email | ...
  tags: string[]
  created: string         // ISO
  attachments: string[]   // caminhos relativos ao vault
  body: string
  path: string            // caminho relativo do .md
  extra?: Record<string, any> // demais campos do frontmatter (ex.: items de uma extração)
}

const KNOWN = new Set(['id', 'type', 'title', 'source', 'tags', 'created', 'attachments'])

export const vaultDir = () => path.resolve(useRuntimeConfig().vaultDir)

export function newId(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  return `${stamp}-${randomBytes(2).toString('hex')}`
}

export const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export function safeName(name: string) {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\-]+/g, '_').slice(0, 120) || 'arquivo'
}

/** Resolve um caminho relativo garantindo que não escape do vault. */
export function resolveInVault(rel: string) {
  const root = vaultDir()
  const abs = path.resolve(root, rel)
  if (abs !== root && !abs.startsWith(root + path.sep)) throw createError({ statusCode: 400, message: 'caminho inválido' })
  return abs
}

export function serialize(e: Entry) {
  const fm: Record<string, unknown> = { id: e.id, type: e.type, created: e.created, tags: e.tags }
  if (e.title) fm.title = e.title
  if (e.source) fm.source = e.source
  if (e.attachments.length) fm.attachments = e.attachments
  Object.assign(fm, JSON.parse(JSON.stringify(e.extra ?? {}))) // remove undefined
  return matter.stringify(e.body.endsWith('\n') ? e.body : e.body + '\n', fm)
}

export function parse(raw: string, rel: string): Entry {
  const { data, content } = matter(raw)
  const created = data.created ? new Date(data.created) : new Date()
  return {
    id: String(data.id ?? rel.replace(/\.md$/, '').replace(/[\\/]/g, '-')),
    type: String(data.type ?? 'note'),
    title: data.title ? String(data.title) : undefined,
    source: data.source ? String(data.source) : undefined,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    created: isNaN(created.getTime()) ? new Date().toISOString() : created.toISOString(),
    attachments: Array.isArray(data.attachments) ? data.attachments.map(String) : [],
    body: content.trim(),
    path: rel.split(path.sep).join('/'),
    extra: Object.fromEntries(Object.entries(data).filter(([k]) => !KNOWN.has(k))),
  }
}

export async function writeEntry(e: Entry) {
  const abs = resolveInVault(e.path)
  await fs.mkdir(path.dirname(abs), { recursive: true })
  const raw = serialize(e)
  await fs.writeFile(abs, raw, 'utf8')
  return raw
}

export async function readEntry(rel: string) {
  const raw = await fs.readFile(resolveInVault(rel), 'utf8')
  return { entry: parse(raw, rel), raw }
}

/** Lista todos os .md do vault (ignora .git, ocultos e attachments). */
export async function walkMarkdown(dir = vaultDir(), base = vaultDir()): Promise<string[]> {
  const out: string[] = []
  let items: Dirent[] = []
  try { items = await fs.readdir(dir, { withFileTypes: true }) } catch { return out }
  for (const it of items) {
    if (it.name.startsWith('.') || it.name === 'attachments') continue
    const abs = path.join(dir, it.name)
    if (it.isDirectory()) out.push(...await walkMarkdown(abs, base))
    else if (it.name.endsWith('.md') && it.name !== 'README.md') out.push(path.relative(base, abs))
  }
  return out
}
