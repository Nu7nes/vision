<script setup lang="ts">
// Recolhível no editor: título editável + conteúdo (abre/fecha sem sair do editor)
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'
const props = defineProps(nodeViewProps)
const open = ref(true)
</script>

<template>
  <NodeViewWrapper class="wiki-toggle-view my-3 rounded-xl bg-elevated/40">
    <div class="flex items-center gap-1.5 px-2 py-1.5" contenteditable="false">
      <button type="button" class="grid size-6 place-items-center rounded-md text-muted hover:bg-elevated" @click="open = !open">
        <UIcon name="i-lucide-chevron-right" class="size-4 transition-transform duration-300" :class="{ 'rotate-90': open }" />
      </button>
      <input :value="props.node.attrs.title" placeholder="Título do recolhível" class="flex-1 bg-transparent font-medium text-highlighted outline-none placeholder:text-dimmed"
        @input="props.updateAttributes({ title: ($event.target as HTMLInputElement).value })" @keydown.enter.prevent="props.editor.commands.focus(props.getPos()! + 2)">
    </div>
    <NodeViewContent v-show="open" class="ps-9 pe-3 pb-2" />
  </NodeViewWrapper>
</template>
