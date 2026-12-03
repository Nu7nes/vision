import { costOf, audioCostOf } from './pricing'

export interface EstimateInput {
  chars: number                       // texto (digitado + arquivos de texto/PDF/planilha estimados)
  images: number
  audio: { name: string, seconds: number }[]
  skipExtract?: boolean
}

export interface EstimateLine { stage: 'transcribe' | 'extract', model: string, detail: string, cost: number }

// Heurísticas (aproximadas, documentadas para a auditoria):
const SYSTEM_TOKENS = 1200          // instruções + schema
const TOKENS_PER_IMAGE = 85         // detail "low"
const OUTPUT_TOKENS = 1100          // JSON + raciocínio "low"
const CHARS_PER_TOKEN = 4
const CHARS_PER_AUDIO_MIN = 900     // ~150 palavras/min
const MAX_IMAGES = 8

export const usesDiarize = (name: string, seconds: number) => !/^PTT-/i.test(name) && seconds > 120

export function estimateCapture(input: EstimateInput, models: { extract: string, transcribe: string, diarize: string }) {
  const lines: EstimateLine[] = []
  let chars = input.chars
  for (const a of input.audio) {
    const diarize = !!models.diarize && usesDiarize(a.name, a.seconds)
    const model = diarize ? models.diarize : models.transcribe
    lines.push({ stage: 'transcribe', model, detail: `${a.name} · ${Math.ceil(a.seconds / 60)} min${diarize ? ' · com falantes' : ''}`,
      cost: audioCostOf(model, a.seconds) ?? 0 })
    chars += (a.seconds / 60) * CHARS_PER_AUDIO_MIN
  }
  if (!input.skipExtract && (chars > 0 || input.images > 0)) {
    const images = Math.min(input.images, MAX_IMAGES)
    const inTok = SYSTEM_TOKENS + chars / CHARS_PER_TOKEN + images * TOKENS_PER_IMAGE
    lines.push({ stage: 'extract', model: models.extract,
      detail: `~${Math.round(inTok / 100) / 10}k tokens${images ? ` · ${images} imagem(ns)` : ''}`,
      cost: costOf(models.extract, { input: inTok, output: OUTPUT_TOKENS }) ?? 0 })
  }
  return { lines, total: lines.reduce((s, l) => s + l.cost, 0) }
}
