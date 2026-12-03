// Extensões do editor da wiki (Tiptap): tudo que a wiki usa precisa ir e voltar do Markdown sem perda —
// citações [^id], links [[Página]], callouts "> [!tipo]", recolhíveis <details>, tabelas e tarefas.
import { Node, mergeAttributes, type JSONContent } from '@tiptap/core'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'

export const CALLOUT_VARIANTS = ['info', 'tip', 'warning', 'danger', 'note'] as const

/** Citação de um item da base: [^id] */
export const Cite = Node.create({
  name: 'cite',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ id: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-cite]', getAttrs: el => ({ id: (el as HTMLElement).dataset.cite }) }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes({ 'data-cite': HTMLAttributes.id, class: 'wiki-cite', contenteditable: 'false' })],
  markdownTokenizer: {
    name: 'cite',
    level: 'inline',
    start: (src: string) => src.indexOf('[^'),
    tokenize: (src: string) => {
      const m = /^\[\^([^\]\s]+)\]/.exec(src)
      return m ? { type: 'cite', raw: m[0], id: m[1] } as any : undefined
    },
  },
  parseMarkdown: (token: any) => ({ type: 'cite', attrs: { id: token.id } }),
  renderMarkdown: (node: JSONContent) => `[^${node.attrs?.id}]`,
})

/** Link para outra página: [[Título]] */
export const WikiLink = Node.create({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ title: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-wiki-link]', getAttrs: el => ({ title: (el as HTMLElement).dataset.wikiLink }) }],
  renderHTML: ({ HTMLAttributes }) => ['span', { 'data-wiki-link': HTMLAttributes.title, class: 'wiki-link', contenteditable: 'false' }, HTMLAttributes.title],
  markdownTokenizer: {
    name: 'wikiLink',
    level: 'inline',
    start: (src: string) => src.indexOf('[['),
    tokenize: (src: string) => {
      const m = /^\[\[([^\]]+)\]\]/.exec(src)
      return m ? { type: 'wikiLink', raw: m[0], title: m[1] } as any : undefined
    },
  },
  parseMarkdown: (token: any) => ({ type: 'wikiLink', attrs: { title: token.title } }),
  renderMarkdown: (node: JSONContent) => `[[${node.attrs?.title}]]`,
})

/** Callout: "> [!warning] Título" + linhas "> ..." */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ variant: { default: 'info' }, title: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-callout]', getAttrs: el => ({ variant: (el as HTMLElement).dataset.callout, title: (el as HTMLElement).dataset.title ?? '' }) }],
  renderHTML: ({ HTMLAttributes }) => ['div', { 'data-callout': HTMLAttributes.variant, 'data-title': HTMLAttributes.title, class: `wiki-callout wiki-callout-${HTMLAttributes.variant}` }, 0],
  markdownTokenizer: {
    name: 'callout',
    level: 'block',
    start: (src: string) => src.search(/^>\s*\[!/m),
    tokenize: (src: string, _tokens: any, lexer: any) => {
      const m = /^>\s*\[!(\w+)\][ \t]*([^\n]*)\n?((?:>[^\n]*(?:\n|$))*)/.exec(src)
      if (!m) return undefined
      const body = m[3].split('\n').map(l => l.replace(/^>\s?/, '')).join('\n').trim()
      const v = m[1].toLowerCase()
      return { type: 'callout', raw: m[0], variant: (CALLOUT_VARIANTS as readonly string[]).includes(v) ? v : 'note', title: m[2].trim(), tokens: lexer.blockTokens(body || ' ') } as any
    },
  },
  parseMarkdown: (token: any, h: any) => {
    const content = h.parseChildren(token.tokens ?? [])
    return { type: 'callout', attrs: { variant: token.variant, title: token.title }, content: content.length ? content : [{ type: 'paragraph' }] }
  },
  renderMarkdown: (node: JSONContent, h: any) => {
    const inner = h.renderChildren(node.content ?? [], '\n\n').trim()
    return `> [!${node.attrs?.variant}]${node.attrs?.title ? ' ' + node.attrs.title : ''}\n` + inner.split('\n').map((l: string) => l ? `> ${l}` : '>').join('\n')
  },
})

/** Seção recolhível: <details><summary>Título</summary> ... </details> */
export const Toggle = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ title: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-toggle]', getAttrs: el => ({ title: (el as HTMLElement).dataset.toggle }) }],
  renderHTML: ({ HTMLAttributes }) => ['div', { 'data-toggle': HTMLAttributes.title, class: 'wiki-toggle' }, 0],
  markdownTokenizer: {
    name: 'toggle',
    level: 'block',
    start: (src: string) => src.search(/^<details>/im),
    tokenize: (src: string, _tokens: any, lexer: any) => {
      const m = /^<details>\s*(?:<summary>([\s\S]*?)<\/summary>)?\s*\n([\s\S]*?)\n?<\/details>[^\n]*(?:\n|$)/i.exec(src)
      if (!m) return undefined
      return { type: 'toggle', raw: m[0], title: (m[1] ?? '').trim(), tokens: lexer.blockTokens(m[2].trim() || ' ') } as any
    },
  },
  parseMarkdown: (token: any, h: any) => {
    const content = h.parseChildren(token.tokens ?? [])
    return { type: 'toggle', attrs: { title: token.title }, content: content.length ? content : [{ type: 'paragraph' }] }
  },
  renderMarkdown: (node: JSONContent, h: any) =>
    `<details>\n<summary>${node.attrs?.title ?? ''}</summary>\n\n${h.renderChildren(node.content ?? [], '\n\n').trim()}\n\n</details>`,
})

export const wikiExtensions = () => [Cite, WikiLink, Callout, Toggle, TaskList, TaskItem.configure({ nested: true }), TableKit]
