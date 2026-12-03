<script setup lang="ts">
const activity = useActivity()
const busy = computed(() => activity.value.jobs.length + activity.value.tasks.length > 0)
// rodando primeiro (mais recente no topo), depois a fila
const jobs = computed(() => [...activity.value.jobs].sort((a: any, b: any) => (a.status === 'running' ? 0 : 1) - (b.status === 'running' ? 0 : 1)))
const count = computed(() => activity.value.jobs.length + activity.value.tasks.length)
const chipText = computed(() => count.value > 99 ? '99+' : count.value)
const time = (d: string) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const progress = computed(() => {
  const b = activity.value.batch
  return b && b.total > 1 && busy.value ? Math.round(((b.done + b.failed) / b.total) * 100) : null
})
</script>

<template>
  <UPopover :content="{ align: 'end' }">
    <UButton color="neutral" variant="ghost" :aria-label="busy ? 'Processando' : 'Atividade'">
      <UChip :show="busy" :text="chipText" size="xl" color="primary" :ui="{ base: 'px-1 min-w-[1.25rem] h-[1.25rem] text-[10px] font-semibold' }">
        <UIcon :name="busy ? 'i-lucide-loader-circle' : 'i-lucide-activity'" class="size-5" :class="{ 'animate-spin': busy }" />
      </UChip>
      <span class="size-2 rounded-full" :class="activity.connected ? 'bg-success' : 'bg-error'" :title="activity.connected ? 'tempo real conectado' : 'desconectado — reconectando…'" />
    </UButton>

    <template #content>
      <div class="w-96 max-w-[90vw] max-h-[70vh] overflow-auto">
        <div class="p-3 border-b border-default">
          <div class="flex items-center justify-between">
            <span class="font-medium text-sm">Em andamento</span>
            <span v-if="activity.batch && activity.batch.total > 1 && busy" class="text-xs text-muted">
              {{ activity.batch.done + activity.batch.failed }} de {{ activity.batch.total }}
            </span>
          </div>
          <UProgress v-if="progress != null" :model-value="progress" size="xs" class="mt-2" />
          <p v-if="!count" class="text-sm text-muted mt-1">Nada sendo processado.</p>
          <component :is="t.to ? 'NuxtLink' : 'div'" v-for="t in activity.tasks" :key="t.id" :to="t.to" class="flex items-start gap-2 mt-2 text-sm">
            <UIcon name="i-lucide-loader-circle" class="size-4 mt-0.5 shrink-0 animate-spin text-primary" />
            <span class="min-w-0">
              <span class="block truncate">{{ t.title }}</span>
              <span class="block text-xs text-muted">{{ t.step ?? 'iniciando…' }}</span>
            </span>
          </component>
          <UAlert v-if="activity.queue.paused" class="mt-2" color="error" variant="subtle" :description="activity.queue.paused" />
          <NuxtLink v-for="j in jobs" :key="j.id" :to="`/e/${j.id}`" class="flex items-start gap-2 mt-2 text-sm">
            <UIcon :name="j.status === 'running' ? 'i-lucide-loader-circle' : 'i-lucide-clock'" class="size-4 mt-0.5 shrink-0"
              :class="j.status === 'running' ? 'animate-spin text-primary' : 'text-muted'" />
            <span class="min-w-0">
              <span class="block truncate">{{ j.title }}</span>
              <span class="block text-xs text-muted">{{ j.status === 'running' ? (j.step ?? 'iniciando…') : 'na fila' }}</span>
            </span>
          </NuxtLink>
        </div>
        <div class="p-3">
          <span class="font-medium text-sm">Atividade recente</span>
          <p v-if="!activity.feed.length" class="text-sm text-muted mt-1">Sem eventos desde que a página abriu.</p>
          <component :is="f.to ? 'NuxtLink' : 'div'" v-for="(f, i) in activity.feed" :key="i" :to="f.to" class="flex gap-2 mt-2 text-xs">
            <UIcon :name="f.icon" class="size-3.5 mt-0.5 shrink-0" :class="f.color" />
            <span class="flex-1 min-w-0 break-words">{{ f.text }}</span>
            <span class="text-dimmed shrink-0">{{ time(f.at) }}</span>
          </component>
        </div>
      </div>
    </template>
  </UPopover>
</template>
