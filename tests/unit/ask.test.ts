import { describe, it, expect } from 'vitest'
import { fuseRankings, itemText, toVector } from '../../server/lib/ask'

describe('fuseRankings', () => {
  it('quem aparece bem nas duas listas vem primeiro', () => {
    expect(fuseRankings([['a', 'b', 'c'], ['b', 'd']])).toEqual(['b', 'a', 'd', 'c'])
  })
  it('limita', () => expect(fuseRankings([['a', 'b', 'c']], 60, 2)).toEqual(['a', 'b']))
})

it('itemText', () => expect(itemText({ statement: 'O WMS fecha às 18h.', quote: 'fecha 18h', category: 'regra-de-negocio' }))
  .toBe('[regra-de-negocio] O WMS fecha às 18h. "fecha 18h"'))
it('toVector', () => expect(toVector([0.1, -2])).toBe('[0.1,-2]'))

import { sessionContext, retrievalQuery, carriedIds, sessionBody, type Turn } from '../../server/lib/ask'
const turn = (q: string, answer: string, ids: string[] = []): Turn => ({ q, answer, found: true, citations: Object.fromEntries(ids.map(i => [i, {}])), related: [], uncited: 0, cost: 0, ms: 0, at: '' })

describe('sessões', () => {
  const turns = [turn('o que é CR?', 'Caixa de reposição [^a.1].', ['a.1']), turn('quem separa?', 'O CD [^b.2].', ['b.2'])]
  it('contexto sem citações e só as últimas', () => {
    expect(sessionContext(turns, 1)).toBe('Usuário: quem separa?\nVocê: O CD.')
  })
  it('busca usa a pergunta anterior', () => {
    expect(retrievalQuery(turns, 'e quando atrasa?')).toBe('quem separa?\ne quando atrasa?')
    expect(retrievalQuery([], 'x')).toBe('x')
  })
  it('itens citados continuam disponíveis', () => expect(carriedIds(turns)).toEqual(['a.1', 'b.2']))
  it('corpo', () => expect(sessionBody(turns)).toContain('## quem separa?\n\nO CD [^b.2].'))
})
