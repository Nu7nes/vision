import { describe, it, expect } from 'vitest'
import { verifyItems, normalize } from '../../server/lib/quotes'

const source = 'Ana: é aquele problema do CEP sem hífen, a API deles rejeita\nMarcos: o job de reenvio roda a cada 30 min'

describe('normalize', () => {
  it('ignora acento, caixa, aspas e espaços repetidos', () => {
    expect(normalize('  É   "Aquele"  ')).toBe('e aquele')
  })
})

describe('verifyItems', () => {
  it('mantém fato com citação literal (tolerando acento/caixa)', () => {
    const [it0] = verifyItems([{ kind: 'fact', statement: 's', quote: 'A API DELES REJEITA', confidence: 0.9, reasoning: '' }], source)
    expect(it0.kind).toBe('fact')
    expect(it0.quoteVerified).toBe(true)
  })

  it('rebaixa fato cuja citação não existe na fonte', () => {
    const [it0] = verifyItems([{ kind: 'fact', statement: 's', quote: 'a API aceita qualquer CEP', confidence: 0.9, reasoning: 'r' }], source)
    expect(it0.kind).toBe('inference')
    expect(it0.confidence).toBeLessThanOrEqual(0.6)
    expect(it0.quoteVerified).toBe(false)
    expect(it0.demoted).toBe(true)
  })

  it('aceita citação que atravessa falas/mensagens (ignora prefixos "[hh:mm] Autor:")', () => {
    const transcript = '[00:09] A: Você não\n[00:09] B: tá\n[00:09] A: não entende as coisas.'
    const [t] = verifyItems([{ kind: 'fact', statement: 's', quote: 'Você não tá não entende as coisas', confidence: 0.9, reasoning: '' }], transcript)
    expect(t.kind).toBe('fact')
    const chat = '[10:12] Robson Silva (Nalin): pedido travou\n[10:13] Robson Silva (Nalin): na integração'
    const [c] = verifyItems([{ kind: 'fact', statement: 's', quote: 'pedido travou na integração', confidence: 0.9, reasoning: '' }], chat)
    expect(c.kind).toBe('fact')
  })

  it('aceita citação contínua de uma pessoa que pula a interrupção de outra', () => {
    const t = '[02:52] A: eu pego trinta packs\n[02:56] B: Não,\n[02:56] A: e jogo dentro da caixa máster.'
    const [ok] = verifyItems([{ kind: 'fact', statement: 's', quote: 'eu pego trinta packs e jogo dentro da caixa máster', confidence: 0.9, reasoning: '' }], t)
    expect(ok.kind).toBe('fact')
    // mas não aceita misturar falas de pessoas diferentes fora de ordem
    const [bad] = verifyItems([{ kind: 'fact', statement: 's', quote: 'trinta packs e jogo Não', confidence: 0.9, reasoning: '' }], t)
    expect(bad.kind).toBe('inference')
  })

  it('aceita citação que inclui o próprio prefixo da fala', () => {
    const [t] = verifyItems([{ kind: 'fact', statement: 's', quote: 'B: tá', confidence: 0.9, reasoning: '' }], '[00:09] A: Você não\n[00:09] B: tá')
    expect(t.kind).toBe('fact')
  })

  it('rebaixa fato sem citação', () => {
    const [it0] = verifyItems([{ kind: 'fact', statement: 's', quote: '', confidence: 0.9, reasoning: '' }], source)
    expect(it0.kind).toBe('inference')
  })

  it('não mexe em inferências e perguntas, mas registra se a citação confere', () => {
    const out = verifyItems([
      { kind: 'inference', statement: 'i', quote: 'roda a cada 30 min', confidence: 0.7, reasoning: 'r' },
      { kind: 'question', statement: 'q', quote: '', confidence: 0.5, reasoning: '' },
    ], source)
    expect(out.map(i => i.kind)).toEqual(['inference', 'question'])
    expect(out[0].quoteVerified).toBe(true)
    expect(out.every(i => !i.demoted)).toBe(true)
  })
})
