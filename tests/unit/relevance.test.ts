import { describe, it, expect } from 'vitest'
import { relevanceOf, classifyBatches, acceptClassified } from '../../server/lib/relevance'

describe('relevância', () => {
  it('só cotidiano é irrelevante', () => {
    expect(relevanceOf('cotidiano')).toBe('irrelevante')
    expect(relevanceOf('regra-de-negocio')).toBe('relevante')
    expect(relevanceOf(undefined)).toBe('relevante')
  })
  it('lotes', () => expect(classifyBatches(Array.from({ length: 250 }, (_, i) => ({ id: String(i) }))).map(b => b.length)).toEqual([100, 100, 50]))
  it('descarta ids inventados, categorias desconhecidas e repetidos', () => {
    expect(acceptClassified(['a', 'b'], [
      { id: 'a', category: 'sistema' }, { id: 'x', category: 'sistema' }, { id: 'b', category: 'fofoca' }, { id: 'a', category: 'cotidiano' },
    ])).toEqual([{ id: 'a', category: 'sistema' }])
  })
})
