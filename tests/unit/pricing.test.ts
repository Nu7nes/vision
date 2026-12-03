import { describe, it, expect } from 'vitest'
import { costOf, audioCostOf, priceOf } from '../../server/lib/pricing'

describe('pricing', () => {
  it('calcula custo de chat com tokens em cache', () => {
    // gpt-5.6-luna: 0.20 in / 1.20 out / 0.02 cached (por 1M)
    const c = costOf('gpt-5.6-luna', { input: 1_000_000, cachedInput: 500_000, output: 100_000 })
    expect(c).toBeCloseTo(0.5 * 0.20 + 0.5 * 0.02 + 0.1 * 1.20, 6)
  })

  it('aceita ids com data (snapshot) usando o preço do modelo base', () => {
    expect(priceOf('gpt-5.4-mini-2026-03-17')).toEqual(priceOf('gpt-5.4-mini'))
  })

  it('embeddings só cobram entrada', () => {
    expect(costOf('text-embedding-3-small', { input: 1_000_000, output: 0 })).toBeCloseTo(0.02, 6)
  })

  it('áudio cobra por minuto', () => {
    expect(audioCostOf('gpt-4o-mini-transcribe', 600)).toBeCloseTo(0.03, 6)
  })

  it('modelo desconhecido retorna null (custo não estimável, mas registrado)', () => {
    expect(costOf('modelo-x', { input: 10, output: 10 })).toBeNull()
  })
})
