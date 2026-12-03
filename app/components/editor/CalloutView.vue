<script setup lang="ts">
// Callout no editor: troca o tipo clicando no ícone, título opcional
import { NodeViewWrapper, NodeViewContent, nodeViewProps } from '@tiptap/vue-3'
const props = defineProps(nodeViewProps)
const V: Record<string, { icon: string, cls: string, ic: string, label: string }> = {
  info: { icon: 'i-lucide-info', cls: 'bg-info/8', ic: 'text-info', label: 'Informação' },
  tip: { icon: 'i-lucide-lightbulb', cls: 'bg-success/8', ic: 'text-success', label: 'Dica' },
  warning: { icon: 'i-lucide-triangle-alert', cls: 'bg-warning/10', ic: 'text-warning', label: 'Atenção' },
  danger: { icon: 'i-lucide-octagon-alert', cls: 'bg-error/8', ic: 'text-error', label: 'Perigo' },
  note: { icon: 'i-lucide-sticky-note', cls: 'bg-elevated/70', ic: 'text-muted', label: 'Nota' },
}
const v = computed(() => V[props.node.attrs.variant] ?? V.note)
const items = computed(() => Object.entries(V).map(([k, x]) => ({ label: x.label, icon: x.icon, onSelect: () => props.updateAttributes({ variant: k }) })))
</script>

<template>
  <NodeViewWrapper class="my-3 flex gap-3 rounded-xl px-4 py-3 transition-colors duration-300" :class="v!.cls">
    <div contenteditable="false" class="pt-0.5">
      <UDropdownMenu :items="items">
        <button type="button" class="grid size-6 place-items-center rounded-md hover:bg-default/60 transition-colors" title="Trocar tipo">
          <UIcon :name="v!.icon" class="size-[1.15em]" :class="v!.ic" />
        </button>
      </UDropdownMenu>
    </div>
    <div class="min-w-0 flex-1">
      <input contenteditable="false" :value="props.node.attrs.title" placeholder="Título (opcional)" class="w-full bg-transparent font-medium text-highlighted outline-none placeholder:text-dimmed/70"
        @input="props.updateAttributes({ title: ($event.target as HTMLInputElement).value })">
      <NodeViewContent />
    </div>
  </NodeViewWrapper>
</template>
