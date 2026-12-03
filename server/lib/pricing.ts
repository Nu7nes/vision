// Preços em US$ por 1M de tokens, tier Standard, contexto curto (<272k tokens).
// Fonte: https://developers.openai.com/pt-BR/api/docs/pricing — consultado em 2026-12-01.
// Atualize aqui quando mudarem. Áudio: US$ por minuto ("custo estimado" da mesma página).
interface Price { input: number, cachedInput?: number, output: number }

export const PRICES: Record<string, Price> = {
  'gpt-5-nano': { input: 0.05, cachedInput: 0.005, output: 0.40 },
  'gpt-5-mini': { input: 0.25, cachedInput: 0.025, output: 2.00 },
  'gpt-5.4-nano': { input: 0.20, cachedInput: 0.02, output: 1.25 },
  'gpt-5.6-luna': { input: 0.20, cachedInput: 0.02, output: 1.20 },
  'gpt-5.4-mini': { input: 0.75, cachedInput: 0.075, output: 4.50 },
  'gpt-5.6-terra': { input: 2.00, cachedInput: 0.20, output: 12.00 },
  'gpt-5.4': { input: 2.50, cachedInput: 0.25, output: 15.00 },
  'gpt-5.5': { input: 5.00, cachedInput: 0.50, output: 30.00 },
  'gpt-5.6-sol': { input: 5.00, cachedInput: 0.50, output: 30.00 },
  'text-embedding-3-small': { input: 0.02, output: 0 },
  'text-embedding-3-large': { input: 0.13, output: 0 },
}

export const AUDIO_PRICES: Record<string, number> = {
  'gpt-4o-mini-transcribe': 0.003,
  'gpt-transcribe': 0.0045,
  'gpt-4o-transcribe': 0.006,
  'gpt-4o-transcribe-diarize': 0.006,
}

const base = (model: string) => model.replace(/-\d{4}-\d{2}-\d{2}$/, '')

export const priceOf = (model: string) => PRICES[base(model)] ?? null

export interface Usage { input: number, cachedInput?: number, output: number }

export function costOf(model: string, u: Usage): number | null {
  const p = priceOf(model)
  if (!p) return null
  const cached = u.cachedInput ?? 0
  return ((u.input - cached) * p.input + cached * (p.cachedInput ?? p.input) + u.output * p.output) / 1_000_000
}

export function audioCostOf(model: string, seconds: number): number | null {
  const p = AUDIO_PRICES[base(model)]
  return p == null ? null : (seconds / 60) * p
}
