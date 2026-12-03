import { promises as fs } from 'node:fs'
import path from 'node:path'
import { slugify, type Person } from '../lib/people'

// Pessoas ficam em vault/people/<id>.md (fonte da verdade, versionada).
let cache: Person[] | null = null

export async function listPeople(): Promise<Person[]> {
  if (cache) return cache
  const dir = resolveInVault('people')
  let files: string[] = []
  try { files = (await fs.readdir(dir)).filter(f => f.endsWith('.md')) } catch { return (cache = []) }
  const out: Person[] = []
  for (const f of files) {
    const { entry } = await readEntry(`people/${f}`)
    const x = entry.extra ?? {}
    out.push({ id: f.replace(/\.md$/, ''), name: entry.title ?? entry.id, aliases: x.aliases ?? [], role: x.role, me: !!x.me, notes: entry.body || undefined })
  }
  return (cache = out.sort((a, b) => Number(!!b.me) - Number(!!a.me) || a.name.localeCompare(b.name)))
}

export async function savePerson(p: Partial<Person> & { name: string }) {
  const id = p.id || slugify(p.name)
  const people = await listPeople()
  if (p.me) {
    // só pode haver um "eu"
    for (const other of people.filter(o => o.me && o.id !== id)) await writePerson({ ...other, me: false })
  }
  const person: Person = { id, name: p.name.trim(), aliases: [...new Set((p.aliases ?? []).map(a => a.trim()).filter(Boolean))], role: p.role?.trim() || undefined, me: !!p.me, notes: p.notes }
  await writePerson(person)
  cache = null
  emit('people.changed', { id })
  return person
}

async function writePerson(p: Person) {
  await saveEntry({
    id: `person-${p.id}`, type: 'person', title: p.name, tags: ['pessoa'],
    created: new Date().toISOString(), attachments: [], body: p.notes ?? '', path: `people/${p.id}.md`,
    extra: { aliases: p.aliases, role: p.role, me: p.me || undefined },
  }, `pessoa: ${p.name}`)
}

export async function deletePerson(id: string) {
  await fs.rm(resolveInVault(`people/${path.basename(id)}.md`), { force: true })
  await db().query('delete from documents where path = $1', [`people/${path.basename(id)}.md`])
  cache = null
  scheduleCommit(`pessoa removida: ${id}`)
  emit('people.changed', { id })
}

/** Autores que aparecem nas conversas importadas. */
export async function conversationAuthors() {
  const { rows } = await db().query<{ body: string }>(`select body from documents where type = 'raw' and source = 'whatsapp'`)
  const count = new Map<string, number>()
  for (const r of rows) {
    for (const m of r.body.matchAll(/^\[\d{2}:\d{2}\] ([^:\n]{1,80}):/gm)) count.set(m[1], (count.get(m[1]) ?? 0) + 1)
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([name, messages]) => ({ name, messages }))
}
