import { describe, it, expect } from 'vitest'
import { collectEntities, itemsForPage, checkCitations, parseMarkdown, parseInline, pageSlug, type WikiSource } from '../../server/lib/wiki'

const src = (capture: string, created: string, entities: [string, string][], items: [string, 'fact' | 'inference' | 'question', string][]): WikiSource => ({
  capture, created, entities: entities.map(([name, type]) => ({ name, type })),
  items: items.map(([id, kind, statement]) => ({ id, kind, statement })),
})

const sources = [
  src('c1', '2025-01-01', [['Robson Silva', 'pessoa'], ['Platinum', 'sistema']], [['c1.1', 'fact', 'Robson configurou o Platinum.']]),
  src('c2', '2025-02-01', [['robson silva', 'pessoa']], [['c2.1', 'fact', 'Inventário 126 encerrado.'], ['c2.2', 'question', 'Quem aprova?']]),
  src('c3', '2025-03-01', [['Jadlog', 'empresa']], [['c3.1', 'fact', 'O frete do Platinum usa a Jadlog.']]),
]

describe('collectEntities', () => {
  it('agrupa grafias iguais (sem acento/caixa) e ordena por capturas', () => {
    const e = collectEntities(sources)
    expect(e[0]).toMatchObject({ name: 'Robson Silva', captures: 2, items: 3, variants: ['Robson Silva', 'robson silva'] })
    expect(e.map(x => x.name)).toContain('Jadlog')
  })
})

describe('itemsForPage', () => {
  it('pega itens das capturas que citam a entidade e dos textos que a mencionam, mais recentes primeiro', () => {
    expect(itemsForPage(['Platinum'], sources).map(i => i.id)).toEqual(['c3.1', 'c1.1'])
  })
  it('perguntas vêm depois', () => {
    expect(itemsForPage(['Robson Silva'], sources).map(i => i.id)).toEqual(['c2.1', 'c1.1', 'c2.2'])
  })
  it('só o que ainda não foi visto (atualização incremental)', () => {
    expect(itemsForPage(['Robson Silva'], sources, 120, new Set(['c1.1', 'c2.2'])).map(i => i.id)).toEqual(['c2.1'])
  })
  it('fora: rejeitados e cotidiano não confirmado', () => {
    const s = [src('c9', '2025-04-01', [['WMS', 'sistema']], [['c9.1', 'fact', 'a'], ['c9.2', 'fact', 'b'], ['c9.3', 'fact', 'c']])]
    s[0].items[0].status = 'rejected'
    s[0].items[1].relevance = 'irrelevante'
    s[0].items[2].relevance = 'irrelevante'; s[0].items[2].status = 'confirmed'
    expect(itemsForPage(['WMS'], s).map(i => i.id)).toEqual(['c9.3'])
  })
  it('ignora apelidos muito curtos', () => expect(itemsForPage(['ab'], sources)).toEqual([]))
})

describe('checkCitations', () => {
  it('citação no fim do parágrafo cobre as frases anteriores dele', () => {
    const r = checkCitations('CR significa caixa de reposição. Ela é enviada para a loja depois da separação [^c1.1].', new Set(['c1.1']))
    expect(r.uncited).toBe(0)
  })
  it('frase depois da última citação fica sem fonte', () => {
    expect(checkCitations('O WMS fecha às 18h [^c1.1]. Depois disso ninguém mexe nele.', new Set(['c1.1'])).uncited).toBe(1)
  })
  it('remove citações inventadas e conta frases sem fonte', () => {
    const r = checkCitations('# T\n\nO Platinum é usado no frete [^c3.1]. Robson cuida dele [^x9]. Frase sem nenhuma fonte aqui.', new Set(['c3.1']))
    expect(r.invalid).toEqual(['x9'])
    expect(r.cited).toEqual(['c3.1'])
    expect(r.markdown).toContain('Robson cuida dele.')
    expect(r.sentences).toBe(3)
    expect(r.uncited).toBe(2)
  })
})

describe('markdown', () => {
  it('inline: citação, link da wiki, negrito e código', () => {
    expect(parseInline('Ver [[Platinum Financeiro]] e **isso** `x` [^c1.1]')).toEqual([
      { t: 'text', v: 'Ver ' }, { t: 'link', title: 'Platinum Financeiro', slug: 'platinum-financeiro' },
      { t: 'text', v: ' e ' }, { t: 'bold', v: 'isso' }, { t: 'text', v: ' ' }, { t: 'code', v: 'x' },
      { t: 'text', v: ' ' }, { t: 'cite', id: 'c1.1' },
    ])
  })
  it('blocos', () => {
    expect(parseMarkdown('## A\ntexto\ncontinua\n\n- item\n### B').map(b => b.type)).toEqual(['h2', 'p', 'li', 'h3'])
  })
  it('slug', () => expect(pageSlug('Inventário de Loja')).toBe('inventario-de-loja'))
})

describe('markdown estilo Notion', () => {
  it('lista numerada, tarefas e divisor', () => {
    const b = parseMarkdown('1. um\n2. dois\n- [ ] fazer\n- [x] feito\n---')
    expect(b.map(x => x.type)).toEqual(['ol', 'ol', 'todo', 'todo', 'hr'])
    expect(b[2].checked).toBe(false)
    expect(b[3].checked).toBe(true)
  })
  it('callout com tipo e título; citação comum continua quote', () => {
    const b = parseMarkdown('> [!warning] Atenção\n> não rodar em produção [^a.1]\n> segunda linha\n\n> **Mudou:** x')
    expect(b[0]).toMatchObject({ type: 'callout', variant: 'warning', title: 'Atenção' })
    expect(b[0].children!.map(c => c.type)).toEqual(['p'])
    expect(b[0].children![0].inline.some(i => i.t === 'cite')).toBe(true)
    expect(b[1].type).toBe('quote')
  })
  it('tabela ignora a linha separadora', () => {
    const b = parseMarkdown('| Campo | Uso |\n|---|---|\n| data | agenda [^a.1] |')
    expect(b[0].type).toBe('table')
    expect(b[0].rows!.length).toBe(2)
    expect(b[0].rows![1][1].some(i => i.t === 'cite')).toBe(true)
  })
  it('seção recolhível com blocos dentro', () => {
    const b = parseMarkdown('<details>\n<summary>Detalhes técnicos</summary>\n\n- a\n- b\n</details>\ndepois')
    expect(b[0]).toMatchObject({ type: 'toggle', title: 'Detalhes técnicos' })
    expect(b[0].children!.map(c => c.type)).toEqual(['li', 'li'])
    expect(b[1].type).toBe('p')
  })
  it('bloco de código preserva o texto', () => {
    const b = parseMarkdown('```sql\nselect *\n  from x\n```')
    expect(b[0]).toMatchObject({ type: 'code', lang: 'sql', text: 'select *\n  from x' })
  })
  it('itálico, riscado e nível de lista', () => {
    expect(parseInline('a *b* ~~c~~').map(i => i.t)).toEqual(['text', 'italic', 'text', 'strike'])
    expect(parseMarkdown('- a\n  - b')[1].level).toBe(1)
  })
  it('h1 vira título de seção', () => {
    expect(parseMarkdown('# A')[0].type).toBe('h2')
  })
})

describe('checkCitations com blocos', () => {
  it('não conta código, cabeçalhos de callout/recolhível nem separador de tabela', () => {
    const md = '> [!warning] Cuidado com isso\n> Regra importante aqui [^a]\n```sql\nselect coisa from tabela\n```\n<details>\n<summary>Detalhes técnicos</summary>\n</details>\n| A | B |\n|---|---|'
    const r = checkCitations(md, new Set(['a']))
    expect(r.uncited).toBe(0)
  })
})

import { relatedBlock, citedRelated } from '../../server/lib/wiki'
describe('itens relacionados por vetor (escrita da wiki)', () => {
  it('vira um bloco separado, avisando que podem não ser da página', () => {
    const b = relatedBlock([{ id: 'a.1', kind: 'fact', statement: 'NF entra pela tabela X' }])
    expect(b[0]).toMatch(/RELACIONADOS/)
    expect(b[1]).toBe('[a.1] (fato) NF entra pela tabela X')
  })
  it('sem itens, sem bloco', () => { expect(relatedBlock([])).toEqual([]) })
  it('só os citados contam como vistos', () => {
    expect(citedRelated(['a.1', 'b.2'], ['b.2', 'z.9'])).toEqual(['b.2'])
  })
})
