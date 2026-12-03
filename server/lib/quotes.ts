export interface RawItem { kind: string, statement: string, quote: string, confidence: number, reasoning: string }
export interface VerifiedItem extends RawItem { quoteVerified: boolean, demoted: boolean }

export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s*_~"“”'‘’`]+/g, ' ').trim()

/** Fato só é fato se a citação existir literalmente na fonte; senão vira inferência. */
// "[10:12] Robson Silva (Nalin): " ou "[00:09] A: " no início de cada fala/mensagem
const TURN_PREFIX = /^\[\d{1,2}:\d{2}(?::\d{2})?\] [^:\n]{1,80}: ?/gm

/** Falas de cada pessoa em sequência (pulando interrupções dos outros). */
function speakerStreams(source: string) {
  const streams = new Map<string, string[]>()
  let current: string | null = null
  for (const line of source.split('\n')) {
    const m = line.match(/^\[\d{1,2}:\d{2}(?::\d{2})?\] ([^:\n]{1,80}): ?(.*)$/)
    if (m) {
      current = m[1]
      streams.set(current, [...(streams.get(current) ?? []), m[2]])
    } else if (current) {
      streams.get(current)!.push(line) // continuação de mensagem com várias linhas
    }
  }
  return [...streams.values()].map(lines => normalize(lines.join(' ')))
}

export function verifyItems(items: RawItem[], source: string): VerifiedItem[] {
  const hay = normalize(source)
  // versão sem prefixos: permite citações que atravessam várias falas/mensagens
  const hayJoined = normalize(source.replace(TURN_PREFIX, ''))
  const streams = speakerStreams(source)
  return items.map((it) => {
    const quote = it.quote?.trim() ?? ''
    const q = normalize(quote)
    const quoteVerified = quote.length > 0
      && (hay.includes(q) || hayJoined.includes(q) || streams.some(s => s.includes(q)))
    if (it.kind === 'fact' && !quoteVerified) {
      return {
        ...it, kind: 'inference', quoteVerified, demoted: true,
        confidence: Math.min(it.confidence || 0.6, 0.6),
        reasoning: `[rebaixado: ${quote ? 'citação não encontrada literalmente na fonte' : 'fato sem citação'}] ${it.reasoning ?? ''}`.trim(),
      }
    }
    return { ...it, quoteVerified, demoted: false }
  })
}

/** Onde a citação aparece na fonte: linhas ao redor (para mostrar o contexto da conversa/documento). */
export function quoteContext(source: string, quote: string, around = 3) {
  const lines = source.split('\n').filter(l => l.trim())
  const q = normalize(quote)
  if (!q) return null
  // junta tudo e acha a citação no texto contínuo (pode atravessar mensagens); depois mapeia para as linhas
  const norm = lines.map(normalize)
  const offsets: number[] = []
  let joined = ''
  for (const l of norm) { offsets.push(joined.length); joined += l + ' ' }
  const at = joined.indexOf(q)
  if (at < 0) return null
  const lineAt = (pos: number) => { let i = 0; while (i + 1 < offsets.length && offsets[i + 1] <= pos) i++; return i }
  const start = lineAt(at)
  const end = lineAt(at + q.length - 1)
  return {
    before: lines.slice(Math.max(0, start - around), start),
    match: lines.slice(start, end + 1),
    after: lines.slice(end + 1, end + 1 + around),
  }
}
