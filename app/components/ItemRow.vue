<script setup lang="ts">
const props = defineProps<{ item: { id: string, kind: string, statement: string, quote?: string, confidence?: number, reasoning?: string, status: string, quoteVerified?: boolean, demoted?: boolean, category?: string }, link?: string, irrelevant?: boolean }>()
import { CATEGORY_LABEL } from '~~/server/lib/relevance'
const emit = defineEmits<{ changed: [status: string] }>()
const toast = useToast()
const { show } = useSource()
const correct = useCorrect()

const meta = computed(() => ({
  fact: { icon: 'i-lucide-badge-check', color: 'success' as const, cls: 'text-success', label: 'Fato' },
  inference: { icon: 'i-lucide-lightbulb', color: 'warning' as const, cls: 'text-warning', label: 'Inferência' },
  question: { icon: 'i-lucide-circle-help', color: 'info' as const, cls: 'text-info', label: 'Pergunta' },
}[props.item.kind] ?? { icon: 'i-lucide-dot', color: 'neutral' as const, cls: 'text-muted', label: props.item.kind }))

async function setStatus(status: string) {
  try {
    await $fetch(`/api/items/${props.item.id}`, { method: 'PATCH', body: { status } })
    emit('changed', status)
  } catch (e: any) {
    toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
  }
}
</script>

<template>
  <div class="flex gap-3 py-3" :class="{ 'opacity-50': item.status === 'rejected' }">
    <UIcon :name="meta.icon" class="size-5 shrink-0 mt-0.5" :class="meta.cls" />
    <div class="flex-1 min-w-0">
      <p :class="{ 'line-through': item.status === 'rejected' }">{{ item.statement }}</p>
      <blockquote v-if="item.quote" class="mt-1.5 rounded-lg bg-elevated/50 px-3 py-1.5 text-sm text-muted">"{{ item.quote }}"</blockquote>
      <p v-if="item.reasoning && item.kind !== 'fact'" class="mt-1 text-xs text-dimmed">{{ item.reasoning }}</p>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <UBadge :label="meta.label" :color="meta.color" variant="subtle" size="sm" />
        <UBadge v-if="item.category" :label="CATEGORY_LABEL[item.category as keyof typeof CATEGORY_LABEL] ?? item.category" :color="item.category === 'cotidiano' ? 'neutral' : 'primary'" variant="outline" size="sm" />
        <UBadge v-if="item.kind === 'inference' && item.confidence != null" :label="`${Math.round(item.confidence * 100)}% confiança`" color="neutral" variant="outline" size="sm" />
        <UBadge v-if="item.kind === 'fact' && item.quoteVerified" label="citação conferida" color="success" variant="outline" size="sm" icon="i-lucide-quote" />
        <UBadge v-if="item.demoted" label="rebaixado: citação não confere" color="error" variant="outline" size="sm" icon="i-lucide-shield-alert" />
        <UBadge v-if="item.status === 'confirmed'" label="confirmado por você" color="success" variant="solid" size="sm" icon="i-lucide-check" />
        <button v-if="link" type="button" class="text-xs text-primary hover:underline underline-offset-2" @click="show(item.id)">ver onde foi dito</button>
        <div class="ms-auto flex gap-1">
          <template v-if="irrelevant && item.status === 'auto'">
            <UButton size="xs" color="primary" variant="soft" icon="i-lucide-star" label="É relevante" @click="setStatus('confirmed')" />
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-trash-2" label="Descartar" @click="setStatus('rejected')" />
          </template>
          <template v-else-if="item.status === 'auto'">
            <UButton v-if="item.kind !== 'fact'" size="xs" color="success" variant="soft" icon="i-lucide-check" :label="item.kind === 'question' ? 'Resolvida' : 'Confirmar'" @click="setStatus('confirmed')" />
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil-line" label="Corrigir" @click="correct.open(item)" />
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" label="Rejeitar" @click="setStatus('rejected')" />
          </template>
          <UButton v-else size="xs" color="neutral" variant="ghost" icon="i-lucide-undo-2" label="Desfazer" @click="setStatus('auto')" />
        </div>
      </div>
    </div>
  </div>
</template>
