// Correção assistida de transcrições: trechos curtos (cortados nas pausas), sinais de suspeita verificáveis
// e a regra de quando vale revisar à mão vs. retranscrever.
import { normalize } from './quotes'

export interface Range { start: number, end: number }
export interface Suspicion { code: 'idioma' | 'repeticao' | 'pouco-texto' | 'nome', detail: string }
export interface Segment extends Range {
  text: string
  suspect?: Suspicion[]
  corrected?: string      // texto confirmado por uma pessoa (vira fonte confiável)
  correctedAt?: string
}

/** Lê os silêncios do stderr de `ffmpeg -af silencedetect`. */
export function parseSilences(log: string): Range[] {
  const out: Range[] = []
  let open: number | null = null
  for (const m of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const v = Number(m[2])
    if (m[1] === 'start') open = Math.max(0, v)
    else if (open != null) { out.push({ start: open, end: v }); open = null }
  }
  return out
}

/** Trechos de ~target s, cortados no meio da pausa mais próxima; nunca maiores que max. */
export function planChunks(duration: number, silences: Range[], target = 30, max = 45, min = 15): Range[] {
  const out: Range[] = []
  let cur = 0
  const round = (n: number) => Math.round(n * 100) / 100
  while (duration - cur > max) {
    const mids = silences.map(s => (s.start + s.end) / 2).filter(m => m >= cur + min && m <= cur + max)
    const cut = mids.length ? mids.reduce((a, b) => Math.abs(b - cur - target) < Math.abs(a - cur - target) ? b : a) : cur + max
    out.push({ start: cur, end: round(cut) })
    cur = round(cut)
  }
  out.push({ start: cur, end: duration })
  return out
}

// palavras funcionais do inglês que não existem (ou são raras) em português
const EN = new Set('the that this what you your we they he she it is are was were be been have has had do does did will would should could think know mean like just really with from about there their them then than which who because going want'.split(' '))

function lev(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = t
    }
  }
  return d[b.length]
}

/** Sinais verificáveis de que o trecho pode estar errado (nunca "confiança" inventada). */
export function suspicions(text: string, opts: { seconds: number, names?: string[] }): Suspicion[] {
  const out: Suspicion[] = []
  const words = normalize(text).split(/[^a-z0-9]+/).filter(Boolean)
  const en = words.filter(w => EN.has(w))
  if (en.length >= 3 && en.length / words.length >= 0.2) out.push({ code: 'idioma', detail: `palavras em inglês: ${[...new Set(en)].slice(0, 5).join(', ')}` })

  for (let i = 0, run = 1; i < words.length; i++) {
    run = i && words[i] === words[i - 1] ? run + 1 : 1
    if (run === 4) { out.push({ code: 'repeticao', detail: `"${words[i]}" repetido em sequência` }); break }
  }

  if (opts.seconds >= 8 && text.trim().length / opts.seconds < 2) out.push({ code: 'pouco-texto', detail: `${text.trim().length} caracteres em ${Math.round(opts.seconds)}s de áudio` })

  const known = (opts.names ?? []).flatMap(n => n.split(/\s+/)).filter(n => n.length >= 4)
  const knownNorm = new Set(known.map(normalize))
  const seen = new Set<string>()
  for (const w of text.match(/\b\p{Lu}[\p{L}]{3,}\b/gu) ?? []) {
    const nw = normalize(w)
    if (knownNorm.has(nw) || seen.has(nw)) continue
    const hit = known.find(k => lev(nw, normalize(k)) <= (k.length >= 6 ? 2 : 1))
    if (hit) { seen.add(nw); out.push({ code: 'nome', detail: `"${w}" parece "${hit}"` }) }
  }
  return out
}

/** Regra combinada: revisar à mão só compensa se a parte suspeita for pequena (áudios > 2 min: até 30%). */
export function reviewPolicy(segs: (Range & { suspect?: Suspicion[], corrected?: string })[]) {
  const total = segs.reduce((s, x) => s + (x.end - x.start), 0)
  const pending = segs.filter(s => s.suspect?.length && s.corrected == null)
  const suspectSec = pending.reduce((s, x) => s + (x.end - x.start), 0)
  const suspectRatio = total ? Math.round((suspectSec / total) * 1000) / 1000 : 0
  const mode = !pending.length ? 'none' : total > 120 && suspectRatio > 0.3 ? 'retranscribe' : 'review'
  return { mode: mode as 'none' | 'review' | 'retranscribe', suspectRatio, suspectSec, pending: pending.length, total }
}

/** Texto final: correção humana quando houver. Sem marcas no meio, para as citações literais baterem. */
export function joinSegments(segs: Segment[]) {
  return segs.map(s => (s.corrected ?? s.text).trim()).filter(Boolean).join('\n')
}
