import { describe, it, expect } from 'vitest'
import { decideModel } from '../../server/lib/budget'

const base = { budget: 5, requested: 'gpt-5.4-mini', cheap: 'gpt-5-nano' }

describe('decideModel', () => {
  it('usa o modelo pedido abaixo de 80% do orçamento', () => {
    expect(decideModel({ ...base, spent: 1 })).toEqual({ allowed: true, model: 'gpt-5.4-mini', downgraded: false })
  })

  it('rebaixa para o modelo barato entre 80% e 100%', () => {
    const d = decideModel({ ...base, spent: 4.2 })
    expect(d.allowed).toBe(true)
    expect(d.model).toBe('gpt-5-nano')
    expect(d.downgraded).toBe(true)
    expect(d.reason).toMatch(/80%/)
  })

  it('bloqueia ao atingir o orçamento', () => {
    const d = decideModel({ ...base, spent: 5 })
    expect(d.allowed).toBe(false)
    expect(d.reason).toMatch(/orçamento/)
  })

  it('orçamento 0 = sem limite', () => {
    expect(decideModel({ ...base, budget: 0, spent: 999 }).allowed).toBe(true)
  })

  it('chamadas essenciais (ex.: transcrição) não são rebaixadas, só bloqueadas', () => {
    const d = decideModel({ ...base, requested: 'gpt-4o-mini-transcribe', cheap: undefined, spent: 4.5 })
    expect(d).toMatchObject({ allowed: true, model: 'gpt-4o-mini-transcribe', downgraded: false })
  })
})
