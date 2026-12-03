// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { wikiExtensions } from '../../app/lib/wiki-editor'

const roundtrip = (md: string) => {
  const e = new Editor({ extensions: [StarterKit, Markdown, ...wikiExtensions()], content: md, contentType: 'markdown' })
  const out = e.getMarkdown()
  e.destroy()
  return out
}

describe('editor da wiki: ida e volta do markdown', () => {
  it('citações e links de página', () => {
    const out = roundtrip('O WMS roda no servidor X [^20250115-1127.1] e fala com o [[Platinum]].')
    expect(out).toContain('[^20250115-1127.1]')
    expect(out).toContain('[[Platinum]]')
    expect(out).not.toContain('\\[')
  })
  it('callout com citação dentro', () => {
    const out = roundtrip('> [!warning] Atenção\n> Não rodar em produção [^a.1]')
    expect(out).toContain('> [!warning] Atenção')
    expect(out).toContain('> Não rodar em produção [^a.1]')
  })
  it('recolhível com lista', () => {
    const out = roundtrip('<details>\n<summary>Detalhes</summary>\n\n- a [^x.1]\n- b\n\n</details>')
    expect(out).toContain('<summary>Detalhes</summary>')
    expect(out).toMatch(/- a \[\^x\.1\]/)
    expect(out).toContain('</details>')
  })
  it('tarefas, tabela, código e "Mudou"', () => {
    const md = '- [ ] fazer\n- [x] feito\n\n| Campo | Uso |\n| --- | --- |\n| data | agenda [^a.1] |\n\n```sql\nselect 1\n```\n\n> **Mudou:** antes x [^a]; agora y [^b].'
    const out = roundtrip(md)
    expect(out).toContain('- [ ] fazer')
    expect(out).toContain('- [x] feito')
    expect(out).toMatch(/\| data\s*\| agenda \[\^a\.1\]\s*\|/)
    expect(out).toContain('```sql')
    expect(out).toContain('> **Mudou:** antes x [^a]; agora y [^b].')
  })
  it('títulos e listas preservados', () => {
    const out = roundtrip('## Regras\n\nTexto [^a].\n\n1. um\n2. dois')
    expect(out).toContain('## Regras')
    expect(out).toContain('1. um')
  })
})
