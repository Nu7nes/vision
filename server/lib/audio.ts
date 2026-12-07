export const AUDIO_EXT = /\.(mp3|m4a|wav|ogg|oga|opus|webm|aac|flac|mp4|mpeg|mpga|amr|3gp|wma)$/i
export const isAudio = (name: string) => AUDIO_EXT.test(name)

/** Divide o áudio em partes de até maxSec (a API aceita até 25MB/arquivo; após converter p/ mono 32kbps, 10min ≈ 2.4MB). */
export function planSegments(durationSec: number, maxSec = 600) {
  const out: { start: number, duration: number }[] = []
  for (let start = 0; start < durationSec; start += maxSec)
    out.push({ start, duration: Math.min(maxSec, durationSec - start) })
  return out.length ? out : [{ start: 0, duration: durationSec }]
}

export interface DiarizedSegment { speaker: string, start: number, end: number, text: string }

const mmss = (sec: number) => {
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const p = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${p(m)}:${p(s % 60)}` : `${p(m)}:${p(s % 60)}`
}

/** Une as partes transcritas: ajusta tempos pelo offset e junta falas seguidas do mesmo falante. */
export function mergeDiarized(parts: { offset: number, segments: DiarizedSegment[] }[]) {
  const turns: { speaker: string, start: number, text: string }[] = []
  for (const p of parts) {
    const firstOfPart = turns.length
    for (const s of p.segments) {
      // rótulos de falante valem só dentro de uma parte: nunca junta falas entre partes
      const last = turns.length > firstOfPart ? turns.at(-1) : undefined
      const text = s.text.trim()
      if (!text) continue
      if (last && last.speaker === s.speaker) last.text += ' ' + text
      else turns.push({ speaker: s.speaker, start: p.offset + s.start, text })
    }
  }
  return turns.map(t => `[${mmss(t.start)}] ${t.speaker}: ${t.text}`).join('\n')
}

/** Guardar áudio em Opus 24 kbps (voz): ~5x menor, mesma duração. O original sai do git para .originals/. */
export const OPUS_BITRATE = '24k'
export function compactPlan(rel: string, info: { codec?: string, bitrate?: number, video?: boolean }) {
  if (!isAudio(rel) || info.video) return null
  const bitrate = info.bitrate ?? Infinity
  if (bitrate <= 40000) return null // já leve (ex.: áudio do WhatsApp ~19 kbps)
  return { target: rel.replace(/\.[^./]+$/, '.opus'), original: `.originals/${rel}` }
}

/** Dado um .opus comprimido e os arquivos da pasta correspondente em .originals/, devolve o caminho do original. */
export function originalMatch(rel: string, files: string[]): string | null {
  if (!/\.opus$/i.test(rel)) return null
  const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
  const base = rel.slice(dir.length ? dir.length + 1 : 0)
  if (/\.c\.opus$/i.test(base)) {
    const want = base.replace(/\.c\.opus$/i, '.opus')
    return files.includes(want) ? `.originals/${dir}/${want}` : null
  }
  const stem = base.replace(/\.opus$/i, '')
  const hit = files.find(f => f.slice(0, f.lastIndexOf('.')) === stem && isAudio(f))
  return hit ? `.originals/${dir}/${hit}` : null
}
