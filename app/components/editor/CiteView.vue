<script setup lang="ts">
// Citação no editor: número com a fonte ao passar o mouse; clique abre o painel de fonte
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
const props = defineProps(nodeViewProps)
const citations = inject<Ref<Record<string, any>>>('wiki-citations', ref({}))
const c = computed(() => citations.value[props.node.attrs.id])
const { show } = useSource()
</script>

<template>
  <NodeViewWrapper as="span" class="inline">
    <UPopover mode="hover" :open-delay="150">
      <button type="button" contenteditable="false" class="wiki-cite cursor-pointer" :class="{ 'opacity-50': !c }" @click="show(props.node.attrs.id)" />
      <template #content>
        <div class="max-w-sm space-y-1.5 p-3 text-xs">
          <p v-if="c">{{ c.statement }}</p>
          <p v-else class="text-muted">Fonte {{ props.node.attrs.id }}</p>
          <p class="text-dimmed">Clique para ver onde foi dito · Backspace remove</p>
        </div>
      </template>
    </UPopover>
  </NodeViewWrapper>
</template>
