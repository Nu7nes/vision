<script setup lang="ts">
const route = useRoute()
const toast = useToast()
const { data: e, error, refresh } = await useFetch<any>(`/api/entries/${route.params.id}`)
const isImage = (p: string) => /\.(png|jpe?g|gif|webp|svg)$/i.test(p)
const fileName = (p: string) => p.split('/').pop()
const running = ref(false)

const x = computed(() => e.value?.extraction?.extra)
const groups = computed(() => {
  const items: any[] = x.value?.items ?? []
  return [
    { kind: 'fact', label: 'Fatos', list: items.filter(i => i.kind === 'fact') },
    { kind: 'inference', label: 'Inferências', list: items.filter(i => i.kind === 'inference') },
    { kind: 'question', label: 'Perguntas', list: items.filter(i => i.kind === 'question') },
  ].filter(g => g.list.length)
})

// estado ao vivo: a etapa atual vem dos eventos (job.step)
const activity = useActivity()
const job = computed(() => activity.value.jobs.find(j => j.id === route.params.id))
const working = computed(() => running.value || !!job.value)
onAppEvent(['job.done', 'job.failed', 'item.updated', 'ai.call'], (ev) => {
  if (ev.id === route.params.id || ev.captureId === route.params.id) {
    if (ev.type === 'job.done' || ev.type === 'job.failed') running.value = false
    refresh()
  }
})

async function extract() {
  running.value = true
  try {
    await $fetch(`/api/entries/${route.params.id}/extract`, { method: 'POST' })
  } catch (err: any) {
    running.value = false
    toast.add({ title: 'Falha ao enfileirar', description: err.data?.message || err.message, color: 'error' })
  }
}
const tabKind = ref('fact')
watch(groups, g => { if (g.length && !g.some(x => x.kind === tabKind.value)) tabKind.value = g[0].kind }, { immediate: true })
const current = computed(() => groups.value.find(g => g.kind === tabKind.value))
</script>

<template>
  <UEmpty v-if="error" icon="i-lucide-file-x" title="Não encontrado" />
  <div v-else-if="e" class="space-y-8">
    <!-- cabeçalho -->
    <header>
      <div class="rise flex flex-wrap items-center gap-2 text-xs text-dimmed">
        <NuxtLink to="/capture" class="hover:text-default transition-colors">Capturas</NuxtLink>
        <UIcon name="i-lucide-chevron-right" class="size-3" />
        <span class="flex items-center gap-1"><UIcon :name="sourceMeta[e.source]?.icon ?? 'i-lucide-file-text'" class="size-3.5" />{{ sourceMeta[e.source]?.label ?? e.source ?? 'sem origem' }}</span>
        <span>· {{ fmtDate(e.created) }}</span>
      </div>
      <h1 class="rise mt-3 text-3xl font-semibold tracking-tight text-highlighted" style="--i: 1">{{ e.title || e.extraction?.title || 'Captura' }}</h1>
      <div v-if="e.tags?.length" class="rise mt-3 flex flex-wrap gap-1.5" style="--i: 2">
        <span v-for="t in e.tags" :key="t" class="rounded-md bg-elevated px-2 py-0.5 text-xs">{{ t }}</span>
      </div>
    </header>

    <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_28rem]">
      <!-- original -->
      <section class="min-w-0 space-y-5">
        <p class="text-xs font-medium uppercase tracking-wider text-dimmed">Original</p>
        <div v-if="e.body" class="rise whitespace-pre-wrap rounded-2xl bg-elevated/40 p-5 text-sm leading-relaxed" style="--i: 3">{{ e.body }}</div>
        <div v-if="e.attachments.length" class="grid gap-3 sm:grid-cols-2">
          <a v-for="(a, i) in e.attachments" :key="a" :href="`/api/files/${a}`" target="_blank" class="rise group block" :style="{ '--i': 3 + i }">
            <img v-if="isImage(a)" :src="`/api/files/${a}`" class="w-full rounded-2xl ring-1 ring-default transition-transform duration-300 group-hover:scale-[1.01]">
            <span v-else class="flex items-center gap-2.5 rounded-2xl bg-elevated/50 px-3 py-2.5 text-sm hover:bg-elevated transition-colors">
              <UIcon name="i-lucide-paperclip" class="size-4 text-muted" /><span class="truncate">{{ fileName(a) }}</span>
              <UIcon name="i-lucide-arrow-up-right" class="ms-auto size-4 text-dimmed transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </a>
        </div>
        <div v-for="(t, a) in e.derived" :key="a">
          <TranscriptPanel :capture-id="e.id" :attachment="String(a)" :text="t" :versions="e.versions?.[a]" :segments="e.segments?.[a]" :busy="working" @changed="refresh()" />
        </div>
        <p class="font-mono text-[11px] text-dimmed">{{ e.path }}</p>
      </section>

      <!-- o que a IA entendeu -->
      <aside class="min-w-0">
        <div class="sticky top-20 space-y-5">
          <div class="rise rounded-3xl bg-default p-5 ring-1 ring-default shadow-[0_12px_40px_-16px_rgb(0_0_0/.12)]" style="--i: 2">
            <div class="flex items-center gap-2">
              <span class="grid size-8 place-items-center rounded-xl bg-primary/10"><UIcon name="i-lucide-sparkles" class="size-4 text-primary" /></span>
              <span class="font-medium text-highlighted">O que a IA entendeu</span>
              <UButton v-if="e.aiEnabled" class="ms-auto" size="xs" color="neutral" variant="ghost" :loading="working"
                :icon="x ? 'i-lucide-refresh-cw' : 'i-lucide-wand-sparkles'" :label="x ? 'Reprocessar' : 'Processar'" @click="extract" />
            </div>

            <p v-if="!e.aiEnabled && !x" class="mt-4 text-sm text-muted">IA não configurada: defina NUXT_AI_API_KEY no .env.</p>
            <div v-if="working" class="mt-4 flex items-center gap-2 text-sm">
              <span class="relative flex size-2.5"><span class="absolute inset-0 animate-ping rounded-full bg-primary opacity-60" /><span class="relative size-2.5 rounded-full bg-primary" /></span>
              <span class="sheen font-medium">{{ job?.status === 'queued' ? 'Na fila…' : (job?.step ?? 'Iniciando…') }}</span>
            </div>
            <div v-if="working && !x" class="mt-4 space-y-2.5">
              <div v-for="(w, i) in ['90%', '70%', '80%']" :key="i" class="ghost h-3 rounded-full bg-elevated" :style="{ width: w, '--i': i }" />
            </div>
            <p v-else-if="!x && e.aiEnabled" class="mt-4 text-sm text-muted">Ainda não processado.</p>

            <template v-if="x">
              <p class="mt-4 text-sm leading-relaxed text-toned">{{ x.summary }}</p>
              <div v-if="x.entities?.length" class="mt-3 flex flex-wrap gap-1">
                <span v-for="en in x.entities" :key="en.name" class="rounded-md bg-elevated px-2 py-0.5 text-xs">{{ en.name }}</span>
              </div>
              <!-- contagens viram abas -->
              <div v-if="groups.length" class="mt-5 flex gap-1 rounded-xl bg-elevated/60 p-1 text-xs">
                <button v-for="g in groups" :key="g.kind" type="button" class="relative flex-1 rounded-lg px-2 py-1.5 transition-colors"
                  :class="tabKind === g.kind ? 'text-highlighted' : 'text-muted hover:text-default'" @click="tabKind = g.kind">
                  <Motion v-if="tabKind === g.kind" layout-id="e-tab" :transition="{ type: 'spring', stiffness: 420, damping: 34 }" class="absolute inset-0 rounded-lg bg-default shadow-sm" />
                  <span class="relative">{{ g.label }} <span class="tabular-nums text-dimmed">{{ g.list.length }}</span></span>
                </button>
              </div>
              <div v-if="current" class="-mx-2 mt-2 max-h-[55vh] divide-y divide-default overflow-y-auto px-2 text-sm">
                <AnimatePresence :initial="false" mode="popLayout">
                  <Motion v-for="it in current.list" :key="it.id" layout :initial="{ opacity: 0, y: 8 }" :animate="{ opacity: 1, y: 0 }" :exit="{ opacity: 0 }">
                    <ItemRow :item="it" @changed="refresh()" />
                  </Motion>
                </AnimatePresence>
              </div>
              <details v-if="x.rationale" class="group/r mt-4 text-sm">
                <summary class="flex list-none items-center gap-1 text-xs text-muted hover:text-default [&::-webkit-details-marker]:hidden">
                  <UIcon name="i-lucide-chevron-right" class="transition-transform group-open/r:rotate-90" /> Como a IA interpretou
                </summary>
                <p class="mt-2 rounded-xl bg-elevated/50 p-3 text-muted">{{ x.rationale }}</p>
              </details>
              <p v-if="x.escalation" class="mt-3 rounded-xl bg-warning/10 p-3 text-xs text-warning">{{ x.escalation }}</p>
            </template>
          </div>

          <!-- custo -->
          <details v-if="e.calls?.length" class="group/c rise rounded-2xl ring-1 ring-default" style="--i: 4">
            <summary class="flex list-none items-center gap-2 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
              <UIcon name="i-lucide-receipt" class="size-4 text-muted" /> Uso de IA
              <span class="ms-auto font-medium tabular-nums">US${{ e.calls.reduce((s: number, c: any) => s + (c.cost ?? 0), 0).toFixed(4) }}</span>
              <UIcon name="i-lucide-chevron-down" class="size-4 text-dimmed transition-transform group-open/c:rotate-180" />
            </summary>
            <div class="divide-y divide-default border-t border-default text-xs">
              <div v-for="c in e.calls" :key="c.id" class="flex flex-wrap items-center gap-2 px-4 py-2">
                <span class="size-1.5 rounded-full" :class="c.status === 'ok' ? 'bg-success' : 'bg-error'" />
                <span>{{ c.stage }}</span><code class="text-dimmed">{{ c.model }}</code>
                <span class="ms-auto tabular-nums">US${{ (c.cost ?? 0).toFixed(4) }}</span>
                <span class="w-full text-dimmed">
                  <template v-if="c.audio_seconds">{{ Math.round(c.audio_seconds) }}s de áudio</template>
                  <template v-else>{{ c.input_tokens }} → {{ c.output_tokens }} tokens</template> · {{ (c.ms / 1000).toFixed(1) }}s
                </span>
                <span v-if="c.error" class="w-full text-error">{{ c.error }}</span>
              </div>
            </div>
          </details>
        </div>
      </aside>
    </div>

  </div>
</template>
