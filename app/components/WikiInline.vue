<script setup lang="ts">
import type { Inline } from '~~/server/lib/wiki'
const { show } = useSource()
defineProps<{ inline: Inline[], citations: Record<string, any>, numbers: Map<string, number>, existing: string[], kindLabel: Record<string, string> }>()
</script>

<template>
  <template v-for="(t, i) in inline" :key="i">
    <template v-if="t.t === 'text'">{{ t.v }}</template>
    <strong v-else-if="t.t === 'bold'" class="font-semibold text-highlighted">{{ t.v }}</strong>
    <em v-else-if="t.t === 'italic'">{{ t.v }}</em>
    <s v-else-if="t.t === 'strike'" class="text-muted">{{ t.v }}</s>
    <code v-else-if="t.t === 'code'" class="text-[0.85em] font-mono bg-elevated rounded-md px-1.5 py-0.5">{{ t.v }}</code>
    <NuxtLink v-else-if="t.t === 'link'" :to="`/wiki/${t.slug}`"
      :class="existing.includes(t.slug) ? 'text-highlighted underline decoration-primary/50 decoration-2 underline-offset-4 hover:decoration-primary transition-colors' : 'text-muted underline decoration-dashed decoration-dimmed underline-offset-4'"
      :title="existing.includes(t.slug) ? undefined : 'página ainda não existe'">{{ t.title }}</NuxtLink>
    <UPopover v-else-if="t.t === 'cite'" mode="hover" :open-delay="150">
      <button type="button" @click="show(t.id)"
        class="cursor-pointer align-super text-[10px] font-medium px-0.5 rounded"
        :class="citations[t.id]?.kind === 'inference' ? 'text-warning' : 'text-primary'">[{{ numbers.get(t.id) }}]</button>
      <template #content>
        <div v-if="citations[t.id]" class="p-3 max-w-sm space-y-1.5 text-xs">
          <UBadge :color="citations[t.id].kind === 'fact' ? 'success' : citations[t.id].kind === 'inference' ? 'warning' : 'info'" variant="subtle" size="sm" :label="kindLabel[citations[t.id].kind]" />
          <p>{{ citations[t.id].statement }}</p>
          <p v-if="citations[t.id].quote" class="rounded-md bg-elevated/60 px-2 py-1 text-muted">"{{ citations[t.id].quote }}"</p>
          <p class="text-dimmed">Clique para ver onde foi dito</p>
        </div>
      </template>
    </UPopover>
  </template>
</template>
