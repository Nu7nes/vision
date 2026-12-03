<script setup lang="ts">
// Renderiza o markdown da wiki (sem v-html): citações viram números com a fonte no popover/painel.
import { parseMarkdown, type Block } from '~~/server/lib/wiki'

const props = defineProps<{ markdown: string, citations: Record<string, { id: string, capture_id: string, kind: string, statement: string, quote?: string }>, existing?: string[], animate?: boolean, large?: boolean }>()
const blocks = computed(() => parseMarkdown(props.markdown).map((b, i) => ({ ...b, i })))

// numeração na ordem em que aparecem (inclusive dentro de callouts, recolhíveis e tabelas)
const numbers = computed(() => {
  const m = new Map<string, number>()
  const walk = (bs: Block[]) => {
    for (const b of bs) {
      for (const inl of [b.inline, ...(b.rows?.flat() ?? [])]) for (const i of inl) if (i.t === 'cite' && !m.has(i.id)) m.set(i.id, m.size + 1)
      if (b.children) walk(b.children)
    }
  }
  walk(blocks.value)
  return m
})
</script>

<template>
  <div class="space-y-3" :class="large ? 'text-[15px] leading-7' : 'text-sm leading-relaxed'">
    <WikiBlocks :blocks="blocks" :citations="citations" :numbers="numbers" :existing="existing ?? []" :animate="animate" />
  </div>
</template>
