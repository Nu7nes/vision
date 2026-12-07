// Wiki mantida pela IA: lógica pura (agrupar conhecimento por página, validar citações, ler o markdown).
// Toda frase de uma página cita a origem como [^ID-do-item]; citações que não existem são removidas.
import { slugify } from './people'

export interface WikiItem {
  id: string, kind: 'fact' | 'inference' | 'question', statement: string, quote?: string, created?: string
  status?: string      // auto | confirmed | rejected
  relevance?: string   // relevante | irrelevante (cotidiano); sem valor = relevante
}

/** Fica fora da wiki: o que você rejeitou, e o que a IA marcou como cotidiano (a menos que você tenha confirmado). */
export const usable = (i: WikiItem) => i.status !== 'rejected' && i.status !== 'corrected' && !(i.relevance === 'irrelevante' && i.status !== 'confirmed')
export interface WikiSource { capture: string, created?: string, entities: { name: string, type: string }[], items: WikiItem[] }
export interface EntityStat { name: string, type: string, variants: string[], captures: number, items: number }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const pageSlug = (title: string) => slugify(title) || 'pagina'

/** Entidades citadas nas extrações, agrupadas por grafia normalizada (mais citadas primeiro). */
export function collectEntities(sources: WikiSource[]): EntityStat[] {
  const map = new Map<string, EntityStat & { types: Map<string, number> }>()
  for (const s of sources) {
    const seen = new Set<string>()
    for (const e of s.entities) {
      const k = norm(e.name)
      if (!k) continue
      let st = map.get(k)
      if (!st) map.set(k, st = { name: e.name, type: e.type, variants: [], captures: 0, items: 0, types: new Map() })
      if (!st.variants.includes(e.name)) st.variants.push(e.name)
      st.types.set(e.type, (st.types.get(e.type) ?? 0) + 1)
      if (!seen.has(k)) { seen.add(k); st.captures++; st.items += s.items.length }
    }
  }
  return [...map.values()].map(({ types, ...st }) => ({ ...st, type: [...types].sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.captures - a.captures || a.name.localeCompare(b.name))
}

/** Itens relevantes para uma página: das capturas que citam a entidade, ou cujo texto menciona algum nome dela.
 *  Mais recentes primeiro, limitado (perguntas contam menos). */
export function itemsForPage(aliases: string[], sources: WikiSource[], max = 120, seen?: Set<string>): WikiItem[] {
  const keys = aliases.map(norm).filter(k => k.length >= 3)
  if (!keys.length) return []
  const out: WikiItem[] = []
  const sorted = [...sources].sort((a, b) => (b.created ?? '').localeCompare(a.created ?? ''))
  for (const s of sorted) {
    const byEntity = s.entities.some(e => keys.includes(norm(e.name)))
    for (const it of s.items) {
      if (!usable(it) || seen?.has(it.id)) continue
      const text = norm(it.statement)
      if (byEntity || keys.some(k => text.includes(k))) out.push(it)
    }
  }
  const main = out.filter(i => i.kind !== 'question').slice(0, max)
  const questions = out.filter(i => i.kind === 'question').slice(0, Math.ceil(max / 4))
  return [...main, ...questions]
}

/** Remove citações inexistentes e mede quantas frases ficaram sem fonte. */
export function checkCitations(markdown: string, validIds: Set<string>) {
  const invalid: string[] = []
  const cited = new Set<string>()
  const cleaned = markdown.replace(/\[\^([^\]\s]+)\]/g, (m, id) => {
    if (validIds.has(id)) { cited.add(id); return m }
    invalid.push(id)
    return ''
  }).replace(/[ \t]+([.,;:])/g, '$1')
  let sentences = 0
  let uncited = 0
  let fence = false
  for (const line of cleaned.split('\n')) {
    const t = line.trim()
    if (t.startsWith('```')) { fence = !fence; continue }
    // código, títulos, cabeçalho de callout/recolhível e divisores não são frases
    if (fence || !t || t.startsWith('#') || /^<\/?(details|summary)/i.test(t) || /^>\s*\[!\w+\]/.test(t) || /^(-{3,}|\|?[\s:|-]+\|?)$/.test(t)) continue
    // uma citação cobre a frase dela e as anteriores do mesmo parágrafo;
    // sem fonte é só o que vem depois da última citação
    const parts = t.replace(/^[-*>]\s+/, '').split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ"(])/)
    let covered = false
    for (const s of parts.reverse()) {
      if (/\[\^[^\]]+\]/.test(s)) covered = true
      if (s.replace(/\[\^[^\]]+\]/g, '').trim().length < 12) continue
      sentences++
      if (!covered) uncited++
    }
  }
  return { markdown: cleaned, invalid, cited: [...cited], sentences, uncited }
}

// ---------- leitura do markdown (estilo Notion: títulos, listas, tarefas, callouts, tabelas, recolhíveis, código) ----------
export type Inline =
  | { t: 'text', v: string } | { t: 'bold', v: string } | { t: 'italic', v: string } | { t: 'strike', v: string } | { t: 'code', v: string }
  | { t: 'cite', id: string } | { t: 'link', title: string, slug: string }
export type BlockType = 'h2' | 'h3' | 'p' | 'li' | 'ol' | 'todo' | 'quote' | 'callout' | 'toggle' | 'table' | 'code' | 'hr'
export interface Block {
  type: BlockType, inline: Inline[]
  level?: number, checked?: boolean, variant?: string, title?: string
  children?: Block[], rows?: Inline[][][], text?: string, lang?: string
}
export const CALLOUTS = ['info', 'tip', 'warning', 'danger', 'note'] as const

export function parseInline(s: string): Inline[] {
  const out: Inline[] = []
  const re = /\[\^([^\]\s]+)\]|\[\[([^\]]+)\]\]|\*\*([^*]+)\*\*|~~([^~]+)~~|`([^`]+)`|(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)|(?<!\w)_([^_\s][^_]*?)_(?!\w)/g
  let last = 0
  for (let m; (m = re.exec(s));) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) })
    if (m[1]) out.push({ t: 'cite', id: m[1] })
    else if (m[2]) out.push({ t: 'link', title: m[2], slug: pageSlug(m[2]) })
    else if (m[3]) out.push({ t: 'bold', v: m[3] })
    else if (m[4]) out.push({ t: 'strike', v: m[4] })
    else if (m[5]) out.push({ t: 'code', v: m[5] })
    else out.push({ t: 'italic', v: m[6] ?? m[7] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) })
  return out
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => parseInline(c.trim()))

export function parseMarkdown(md: string): Block[] {
  const lines = md.split('\n')
  let i = 0
  function parse(stop?: (l: string) => boolean): Block[] {
    const blocks: Block[] = []
    let para: string[] = []
    const flush = () => { if (para.length) blocks.push({ type: 'p', inline: parseInline(para.join(' ')) }); para = [] }
    for (; i < lines.length; i++) {
      const raw = lines[i]
      const line = raw.trim()
      if (stop?.(line)) { flush(); return blocks }
      if (!line) { flush(); continue }
      // código
      const code = line.match(/^```(\w*)/)
      if (code) {
        flush()
        const body: string[] = []
        for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) body.push(lines[i])
        blocks.push({ type: 'code', inline: [], lang: code[1] || undefined, text: body.join('\n') })
        continue
      }
      // recolhível
      if (/^<details>/i.test(line)) {
        flush()
        let title = (line.match(/<summary>(.*?)<\/summary>/i)?.[1] ?? '').trim()
        if (!title && /^<summary>/i.test(lines[i + 1]?.trim() ?? '')) { i++; title = lines[i].trim().replace(/<\/?summary>/gi, '').trim() }
        i++
        const children = parse(l => /^<\/details>/i.test(l))
        blocks.push({ type: 'toggle', inline: parseInline(title), title, children })
        continue
      }
      if (/^(-{3,}|\*{3,})$/.test(line)) { flush(); blocks.push({ type: 'hr', inline: [] }); continue }
      const h = line.match(/^(#{1,3})\s+(.*)$/)
      if (h) { flush(); blocks.push({ type: h[1].length === 3 ? 'h3' : 'h2', inline: parseInline(h[2]) }); continue }
      // callout: "> [!tipo] título" seguido de linhas "> ..."
      const co = line.match(/^>\s*\[!(\w+)\]\s*(.*)$/)
      if (co) {
        flush()
        const body: string[] = []
        while (i + 1 < lines.length && /^>/.test(lines[i + 1].trim())) { i++; body.push(lines[i].trim().replace(/^>\s?/, '')) }
        const variant = (CALLOUTS as readonly string[]).includes(co[1].toLowerCase()) ? co[1].toLowerCase() : 'note'
        blocks.push({ type: 'callout', inline: parseInline(co[2]), variant, title: co[2], children: parseMarkdown(body.join('\n')) })
        continue
      }
      const q = line.match(/^>\s?(.*)$/)
      if (q) { flush(); blocks.push({ type: 'quote', inline: parseInline(q[1]) }); continue }
      // tabela
      if (line.startsWith('|')) {
        flush()
        const rows: Inline[][][] = []
        for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
          if (!/^\|?[\s:|-]+\|?$/.test(lines[i].trim())) rows.push(cells(lines[i]))
        }
        i--
        blocks.push({ type: 'table', inline: [], rows })
        continue
      }
      const level = Math.min(3, Math.floor((raw.match(/^\s*/)![0].replace(/\t/g, '  ').length) / 2))
      const todo = line.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/)
      if (todo) { flush(); blocks.push({ type: 'todo', inline: parseInline(todo[2]), checked: todo[1] !== ' ', level }); continue }
      const li = line.match(/^[-*]\s+(.*)$/)
      if (li) { flush(); blocks.push({ type: 'li', inline: parseInline(li[1]), level }); continue }
      const ol = line.match(/^\d+[.)]\s+(.*)$/)
      if (ol) { flush(); blocks.push({ type: 'ol', inline: parseInline(ol[1]), level }); continue }
      para.push(line)
    }
    flush()
    return blocks
  }
  return parse()
}

/** Títulos de seção (para o índice da página). */
export const outline = (md: string) => parseMarkdown(md).filter(b => b.type === 'h2' || b.type === 'h3')
  .map(b => ({ level: b.type === 'h2' ? 2 : 3, text: b.inline.map(x => 'v' in x ? x.v : x.t === 'link' ? x.title : '').join('').trim() }))
  .map(h => ({ ...h, id: pageSlug(h.text) }))

/** Páginas citadas com [[Título]]. */
export const pageLinks = (md: string) => [...new Set([...md.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => pageSlug(m[1])))]

// ---------- itens relacionados por similaridade (vetores) ----------
const KIND_PT: Record<string, string> = { fact: 'fato', inference: 'inferência', question: 'pergunta' }
/** Bloco do prompt com itens parecidos com o assunto da página que não citam o nome dela. */
export function relatedBlock(items: { id: string, kind: string, statement: string }[]): string[] {
  if (!items.length) return []
  return ['ITENS RELACIONADOS (achados por semelhança; podem NÃO ser sobre esta página — use só os que claramente forem, e cite-os normalmente):',
    ...items.map(i => `[${i.id}] (${KIND_PT[i.kind] ?? i.kind}) ${i.statement}`)]
}
/** Relacionados que a página de fato usou (os não usados podem voltar numa próxima atualização). */
export const citedRelated = (related: string[], cited: string[]) => related.filter(id => cited.includes(id))
