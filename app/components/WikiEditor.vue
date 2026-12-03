<script setup lang="ts">
// Editor da página no estilo Notion: "/" insere blocos, "[[" liga outra página, alça para arrastar blocos,
// barra flutuante ao selecionar texto. Lê e grava o mesmo Markdown da wiki (citações [^id] preservadas).
import type { Editor } from '@tiptap/vue-3'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import { wikiExtensions, Cite, Callout, Toggle } from '~/lib/wiki-editor'
import ToggleView from './editor/ToggleView.vue'
import CalloutView from './editor/CalloutView.vue'
import CiteView from './editor/CiteView.vue'

const model = defineModel<string>({ required: true })
const props = defineProps<{ pages: { title: string, kind: string }[], citations?: Record<string, any> }>()
provide('wiki-citations', computed(() => props.citations ?? {}))
// no navegador: blocos com interface própria (título editável, tipo do callout, fonte no hover)
const extensions = wikiExtensions().map(e =>
  e === Toggle ? Toggle.extend({ addNodeView: () => VueNodeViewRenderer(ToggleView as any) })
  : e === Callout ? Callout.extend({ addNodeView: () => VueNodeViewRenderer(CalloutView as any) })
  : e === Cite ? Cite.extend({ addNodeView: () => VueNodeViewRenderer(CiteView as any) })
  : e)

const chain = (e: Editor) => e.chain().focus()
const insert = (content: any) => ({
  canExecute: () => true, isActive: () => false,
  execute: (e: Editor) => chain(e).insertContent(content),
})
const handlers = {
  callout: { canExecute: () => true, isActive: (e: Editor) => e.isActive('callout'),
    execute: (e: Editor, cmd: any) => chain(e).insertContent({ type: 'callout', attrs: { variant: cmd?.variant ?? 'info', title: '' }, content: [{ type: 'paragraph' }] }) },
  toggle: insert({ type: 'toggle', attrs: { title: 'Detalhes' }, content: [{ type: 'paragraph' }] }),
  table: { canExecute: () => true, isActive: (e: Editor) => e.isActive('table'),
    execute: (e: Editor) => (chain(e) as any).insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
  wikiLink: { canExecute: () => true, isActive: () => false,
    execute: (e: Editor, cmd: any) => chain(e).insertContent([{ type: 'wikiLink', attrs: { title: cmd.title } }, { type: 'text', text: ' ' }]) },
}

const slash = [[
  { type: 'label', label: 'Texto' },
  { kind: 'paragraph', label: 'Parágrafo', icon: 'i-lucide-pilcrow' },
  { kind: 'heading', level: 2, label: 'Título', icon: 'i-lucide-heading-2' },
  { kind: 'heading', level: 3, label: 'Subtítulo', icon: 'i-lucide-heading-3' },
], [
  { type: 'label', label: 'Listas' },
  { kind: 'bulletList', label: 'Lista', icon: 'i-lucide-list' },
  { kind: 'orderedList', label: 'Lista numerada', icon: 'i-lucide-list-ordered' },
  { kind: 'taskList', label: 'Tarefas', icon: 'i-lucide-list-checks' },
], [
  { type: 'label', label: 'Blocos' },
  { kind: 'callout', variant: 'info', label: 'Callout: informação', icon: 'i-lucide-info' },
  { kind: 'callout', variant: 'warning', label: 'Callout: atenção', icon: 'i-lucide-triangle-alert' },
  { kind: 'callout', variant: 'tip', label: 'Callout: dica', icon: 'i-lucide-lightbulb' },
  { kind: 'callout', variant: 'danger', label: 'Callout: perigo', icon: 'i-lucide-octagon-alert' },
  { kind: 'toggle', label: 'Recolhível', icon: 'i-lucide-chevrons-down-up' },
  { kind: 'table', label: 'Tabela', icon: 'i-lucide-table' },
  { kind: 'codeBlock', label: 'Código', icon: 'i-lucide-code' },
  { kind: 'blockquote', label: 'Citação', icon: 'i-lucide-text-quote' },
  { kind: 'horizontalRule', label: 'Divisor', icon: 'i-lucide-minus' },
]] as any[]

const KIND_ICON: Record<string, string> = { pessoa: 'i-lucide-user-round', sistema: 'i-lucide-server', processo: 'i-lucide-workflow', empresa: 'i-lucide-building-2', tema: 'i-lucide-hash' }
const linkItems = computed(() => props.pages.map(p => ({ kind: 'wikiLink', title: p.title, label: p.title, icon: KIND_ICON[p.kind] ?? 'i-lucide-file-text' })))

const bubble = [[
  { kind: 'mark', mark: 'bold', icon: 'i-lucide-bold', tooltip: { text: 'Negrito' } },
  { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic', tooltip: { text: 'Itálico' } },
  { kind: 'mark', mark: 'strike', icon: 'i-lucide-strikethrough', tooltip: { text: 'Riscado' } },
  { kind: 'mark', mark: 'code', icon: 'i-lucide-code', tooltip: { text: 'Código' } },
], [
  { kind: 'heading', level: 2, icon: 'i-lucide-heading-2', tooltip: { text: 'Título' } },
  { kind: 'bulletList', icon: 'i-lucide-list', tooltip: { text: 'Lista' } },
  { kind: 'taskList', icon: 'i-lucide-list-checks', tooltip: { text: 'Tarefas' } },
]] as any[]
</script>

<template>
  <UEditor v-slot="{ editor }" v-model="model" content-type="markdown" :extensions="extensions" :handlers="handlers as any"
    placeholder="Escreva, ou digite / para inserir um bloco…" class="wiki-editor min-h-[50vh]"
    :ui="{ base: 'px-0 sm:px-0 py-2 text-[15px] leading-7' }">
    <UEditorToolbar :editor="editor" :items="bubble" layout="bubble" />
    <UEditorDragHandle :editor="editor" />
    <UEditorSuggestionMenu :editor="editor" :items="slash" />
    <UEditorSuggestionMenu :editor="editor" :items="linkItems" char="[[" plugin-key="wikiLinkMenu" :limit="8" />
  </UEditor>
</template>
