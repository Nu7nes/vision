export interface Person {
  id: string
  name: string
  aliases: string[]   // como aparece em conversas (ex.: "Nunes", "Robson Silva (Nalin)")
  role?: string       // cargo/função, contexto
  me?: boolean        // é o dono da base
  notes?: string
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export const slugify = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function resolvePerson(name: string, people: Person[]): Person | null {
  const n = norm(name)
  return people.find(p => norm(p.name) === n || p.aliases.some(a => norm(a) === n)) ?? null
}

export function unknownAuthors(authors: string[], people: Person[]) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const a of authors) {
    const k = norm(a)
    if (!k || seen.has(k) || resolvePerson(a, people)) continue
    seen.add(k)
    out.push(a)
  }
  return out
}

const quoteList = (xs: string[]) => xs.map(x => `"${x}"`).join(', ')

/** Texto para a IA: quem é o usuário e como cada pessoa aparece. */
export function peopleContext(people: Person[]) {
  if (!people.length) return ''
  const me = people.find(p => p.me)
  const lines = ['PESSOAS CONHECIDAS:']
  if (me) lines.push(`O usuário (dono desta base) é ${me.name}${me.aliases.length ? `; nas conversas aparece como ${quoteList(me.aliases)}` : ''}. Refira-se a ele pelo nome.`)
  for (const p of people.filter(p => !p.me)) {
    lines.push(`- ${p.name}${p.role ? ` — ${p.role}` : ''}${p.aliases.length ? ` (aparece como: ${quoteList(p.aliases)})` : ''}`)
  }
  lines.push('Use sempre o nome completo cadastrado nos statements e entities.')
  return lines.join('\n')
}
