import { describe, it, expect } from 'vitest'
import { glossaryPrompt, correctionItem, searchTerms, applyProposal, likePatterns } from '../../server/lib/corrections'

describe('glossário', () => {
  it('vazio não gera nada', () => { expect(glossaryPrompt([])).toBe('') })
  it('lista os termos com prioridade explícita', () => {
    const p = glossaryPrompt([{ id: 'g1', term: 'tbl_log_', meaning: 'prefixo das tabelas da logística (não é "log")', created: '' }])
    expect(p).toContain('GLOSSÁRIO')
    expect(p).toContain('- tbl_log_: prefixo das tabelas da logística')
    expect(p).toMatch(/prioridade/i)
  })
})

describe('item de correção', () => {
  it('vira fato confirmado pelo usuário, ligado ao item corrigido', () => {
    const it = correctionItem({ id: 'corr-1', text: '  tbl_log_ é logística  ', corrects: 'x.3', category: 'sistema' })
    expect(it).toMatchObject({ id: 'corr-1.1', kind: 'fact', statement: 'tbl_log_ é logística', status: 'confirmed', relevance: 'relevante', category: 'sistema', corrects: 'x.3', source: 'user' })
  })
})

describe('termos para achar itens afetados', () => {
  it('pega identificadores técnicos, siglas e trechos entre aspas', () => {
    const t = searchTerms('A tabela tbl_log_danfe é da logística; o prefixo "tbl_log_" e a sigla CR', 'tbl_log_')
    expect(t).toContain('tbl_log_')
    expect(t).toContain('tbl_log_danfe')
    expect(t).toContain('CR')
    expect(t).not.toContain('tabela')
  })
  it('padrões ILIKE escapam _ e %', () => {
    expect(likePatterns(['tbl_log_'])).toEqual(['%tbl\\_log\\_%'])
  })
})

describe('aplicar proposta', () => {
  const base = { id: 'a.1', kind: 'inference', statement: 'tbl_log_danfe guarda logs de DANFE', status: 'auto' }
  it('reescrever guarda o texto anterior e confirma', () => {
    const r = applyProposal(base, { itemId: 'a.1', action: 'rewrite', statement: 'tbl_log_danfe é uma tabela da logística ligada a DANFE', reason: 'r' }, 'corr-1')
    expect(r).toMatchObject({ statement: 'tbl_log_danfe é uma tabela da logística ligada a DANFE', previousStatement: base.statement, correctedBy: 'corr-1', status: 'confirmed' })
  })
  it('descartar marca rejeitado com o motivo', () => {
    expect(applyProposal(base, { itemId: 'a.1', action: 'reject', reason: 'errado' }, 'corr-1')).toMatchObject({ status: 'rejected', correctedBy: 'corr-1' })
  })
  it('manter não muda nada', () => {
    expect(applyProposal(base, { itemId: 'a.1', action: 'keep', reason: 'ok' }, 'corr-1')).toEqual(base)
  })
})
