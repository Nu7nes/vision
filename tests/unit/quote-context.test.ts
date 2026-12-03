import { describe, it, expect } from 'vitest'
import { quoteContext } from '../../server/lib/quotes'

const src = ['[10:01] Ana: bom dia', '[10:02] Robson: a CR vai antes', '[10:03] Ana: por quê?', '[10:04] Robson: porque é urgência', '[10:05] Ana: ok', '[10:06] Ana: valeu'].join('\n')

describe('quoteContext', () => {
  it('acha a linha e traz o entorno', () => {
    expect(quoteContext(src, 'a CR vai antes', 1)).toEqual({ before: ['[10:01] Ana: bom dia'], match: ['[10:02] Robson: a CR vai antes'], after: ['[10:03] Ana: por quê?'] })
  })
  it('ignora acento e caixa', () => expect(quoteContext(src, 'POR QUE?', 0)?.match).toEqual(['[10:03] Ana: por quê?']))
  it('citação que atravessa mensagens', () => {
    expect(quoteContext('linha um começa aqui e continua\nna linha dois até o fim', 'começa aqui e continua na linha dois', 0)?.match).toHaveLength(2)
  })
  it('não encontrada', () => expect(quoteContext(src, 'nada disso existe aqui')).toBeNull())
})
