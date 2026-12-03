import { describe, it, expect } from 'vitest'
import { resolvePerson, unknownAuthors, peopleContext, slugify, type Person } from '../../server/lib/people'

const people: Person[] = [
  { id: 'bruno-nunes', name: 'Bruno Nunes', aliases: ['Nunes', 'Bruno'], me: true, role: 'Dev, assumindo a logística' },
  { id: 'robson-silva', name: 'Robson Silva', aliases: ['Robson Silva (Nalin)', 'Robson'], role: 'Dev atual da logística' },
]

describe('resolvePerson', () => {
  it('encontra pelo nome ou apelido, ignorando caixa e acento', () => {
    expect(resolvePerson('Nunes', people)?.id).toBe('bruno-nunes')
    expect(resolvePerson('robson silva (nalin)', people)?.id).toBe('robson-silva')
    expect(resolvePerson('BRUNO NUNES', people)?.id).toBe('bruno-nunes')
  })
  it('retorna null para desconhecidos', () => {
    expect(resolvePerson('Luciana', people)).toBeNull()
  })
})

describe('unknownAuthors', () => {
  it('lista autores sem pessoa cadastrada, sem repetir', () => {
    expect(unknownAuthors(['Nunes', 'Luciana', 'luciana', 'Robson'], people)).toEqual(['Luciana'])
  })
})

describe('peopleContext', () => {
  it('descreve quem é o usuário e os apelidos de cada pessoa para a IA', () => {
    const ctx = peopleContext(people)
    expect(ctx).toContain('O usuário (dono desta base) é Bruno Nunes')
    expect(ctx).toContain('"Nunes"')
    expect(ctx).toContain('Robson Silva — Dev atual da logística (aparece como: "Robson Silva (Nalin)", "Robson")')
  })
  it('vazio quando não há pessoas', () => {
    expect(peopleContext([])).toBe('')
  })
})

describe('slugify', () => {
  it('gera id estável', () => {
    expect(slugify('Ana Lúcia  Souza')).toBe('ana-lucia-souza')
  })
})
