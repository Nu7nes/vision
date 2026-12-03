<script setup lang="ts">
const toast = useToast()
const { data: s, refresh } = await useFetch<any>('/api/ai/summary')
const { data: calls, refresh: refreshCalls } = await useFetch<any[]>('/api/ai/calls', { query: { limit: 200 } })
const { data: pending, refresh: refreshPending } = await useFetch<any>('/api/ai/pending')
const open = ref<string | null>(null)
const batch = ref(5)
const busy = ref(false)

const pct = computed(() => s.value?.budget ? Math.min(100, (s.value.spent / s.value.budget) * 100) : 0)
const usd = (n: number | null | undefined, d = 4) => n == null ? '—' : `US$${n.toFixed(d)}`
const stageLabel: Record<string, string> = { extract: 'Extração', escalate: 'Escalada', transcribe: 'Transcrição', embed: 'Embeddings', chat: 'Chat', wiki: 'Wiki' }

async function processPending(limit?: number) {
  busy.value = true
  try {
    const r = await $fetch<any>('/api/ai/pending', { method: 'POST', body: { limit } })
    toast.add({ title: `${r.queued} captura(s) na fila`, description: 'Acompanhe pelo ícone de atividade no topo.', color: 'success', icon: 'i-lucide-list-plus' })
    await refreshPending()
  } catch (e: any) {
    toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
  } finally { busy.value = false }
}

// atualiza quando algo relevante acontece (eventos do servidor), sem polling
onAppEvent(['ai.call', 'queue.changed', 'job.done', 'job.failed', 'capture.created', 'import.done', 'budget.paused'],
  debounce(() => { refresh(); refreshCalls(); refreshPending() }, 500))

// ---------- interface ----------
const mounted = ref(false)
onMounted(() => requestAnimationFrame(() => { mounted.value = true }))
const ring = computed(() => mounted.value ? Math.max(pct.value, 0.5) : 0)
const byStage = computed(() => {
  const list = [...(s.value?.byStage ?? [])].sort((a: any, b: any) => (b.cost ?? 0) - (a.cost ?? 0))
  const max = Math.max(...list.map((r: any) => r.cost ?? 0), 1e-9)
  return list.map((r: any) => ({ ...r, share: Math.max(2, ((r.cost ?? 0) / max) * 100) }))
})
const hhmm = (d: string) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const callsByDay = computed(() => {
  const out: { day: string, total: number, list: any[] }[] = []
  const today = new Date().toDateString()
  for (const c of calls.value ?? []) {
    const d = new Date(c.ts)
    const day = d.toDateString() === today ? 'Hoje' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
    const last = out.at(-1)
    if (last?.day === day) { last.list.push(c); last.total += c.cost ?? 0 } else out.push({ day, total: c.cost ?? 0, list: [c] })
  }
  return out
})
</script>

<template>
  <div v-if="s" class="space-y-10">
    <div class="rise">
      <h1 class="text-3xl font-semibold tracking-tight text-highlighted">IA</h1>
      <p class="mt-1 text-muted">Quanto a IA está custando, o que está na fila e cada chamada feita.</p>
    </div>

    <!-- orçamento + fila -->
    <div class="grid gap-4 md:grid-cols-[1fr_16rem]">
      <div class="rise flex items-center gap-6 rounded-3xl bg-default p-6 ring-1 ring-default shadow-[0_12px_40px_-16px_rgb(0_0_0/.12)]" style="--i: 1">
        <!-- anel do orçamento -->
        <div class="relative size-28 shrink-0">
          <svg viewBox="0 0 100 100" class="size-full -rotate-90">
            <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="9" class="text-elevated" />
            <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" pathLength="100"
              :stroke-dasharray="`${ring} 100`" class="transition-[stroke-dasharray] duration-[1.4s] ease-[var(--ease-out-expo)]"
              :class="pct >= 100 ? 'text-error' : pct >= 80 ? 'text-warning' : 'text-primary'" />
          </svg>
          <div class="absolute inset-0 grid place-items-center text-center">
            <div><p class="text-xl font-semibold tabular-nums text-highlighted">{{ Math.round(pct) }}%</p><p class="text-[10px] text-dimmed">do mês</p></div>
          </div>
        </div>
        <div class="min-w-0">
          <p class="text-sm text-muted">Gasto no mês</p>
          <p class="text-4xl font-semibold tracking-tight tabular-nums text-highlighted">{{ usd(s.spent, 3) }}</p>
          <p class="mt-1 text-sm text-muted">de {{ s.budget ? usd(s.budget, 2) : 'sem limite' }}<template v-if="s.budget"> · sobram {{ usd(Math.max(0, s.budget - s.spent), 2) }}</template></p>
          <p class="mt-3 text-xs text-dimmed">Acima de 80% usa {{ s.models.cheap }}; em 100% a IA pausa (a captura continua funcionando).</p>
        </div>
      </div>
      <div class="rise flex flex-col justify-between rounded-3xl bg-elevated/50 p-6" style="--i: 2">
        <p class="text-sm text-muted">Fila agora</p>
        <p class="text-4xl font-semibold tabular-nums text-highlighted">{{ s.queue.active + s.queue.pending }}</p>
        <p class="text-xs text-dimmed">{{ s.unprocessed }} captura(s) sem processar</p>
        <p v-if="s.queue.paused" class="mt-2 rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning">{{ s.queue.paused }}</p>
      </div>
    </div>

    <!-- pendentes -->
    <div v-if="pending?.count" class="rise flex flex-wrap items-center gap-4 rounded-3xl bg-primary/8 p-5" style="--i: 3">
      <span class="grid size-11 place-items-center rounded-2xl bg-primary/15"><UIcon name="i-lucide-inbox" class="size-5 text-primary" /></span>
      <div class="min-w-48 flex-1">
        <p class="font-medium text-highlighted">{{ pending.count }} captura(s) esperando processamento</p>
        <p class="text-sm text-muted">~{{ usd(pending.estimateUsd, 2) }} com {{ pending.model }} · {{ pending.images }} imagens<span v-if="pending.note"> · {{ pending.note }}</span></p>
      </div>
      <UInputNumber v-model="batch" :min="1" :max="pending.count" class="w-28" />
      <UButton :loading="busy" color="neutral" variant="soft" :label="`Processar ${batch}`" @click="processPending(batch)" />
      <UButton :loading="busy" icon="i-lucide-play" label="Processar todas" @click="processPending()" />
    </div>

    <!-- por etapa -->
    <section v-if="s.byStage.length">
      <h2 class="mb-4 text-xs font-medium uppercase tracking-wider text-dimmed">Para onde foi o dinheiro (mês)</h2>
      <div class="space-y-3">
        <div v-for="(r, i) in byStage" :key="r.stage + r.model" class="rise grid grid-cols-[9rem_1fr_6rem] items-center gap-4" :style="{ '--i': i }">
          <div class="min-w-0">
            <p class="text-sm text-highlighted">{{ stageLabel[r.stage] ?? r.stage }}</p>
            <p class="truncate font-mono text-[11px] text-dimmed">{{ r.model }}</p>
          </div>
          <div>
            <div class="h-2.5 overflow-hidden rounded-full bg-elevated">
              <div class="h-full rounded-full bg-primary transition-[width] duration-[1.2s] ease-[var(--ease-out-expo)]" :style="{ width: `${mounted ? r.share : 0}%`, transitionDelay: `${i * 70}ms` }" />
            </div>
            <p class="mt-1 text-[11px] text-dimmed">
              {{ r.calls }} chamada(s)<span v-if="r.errors" class="text-error"> · {{ r.errors }} erro(s)</span> ·
              <template v-if="r.audio_seconds">{{ Math.round(r.audio_seconds / 60) }} min de áudio</template>
              <template v-else>{{ (r.input_tokens / 1000).toFixed(1) }}k → {{ (r.output_tokens / 1000).toFixed(1) }}k tokens</template>
            </p>
          </div>
          <p class="text-end text-sm font-medium tabular-nums">{{ usd(r.cost) }}</p>
        </div>
      </div>
    </section>

    <!-- chamadas -->
    <section>
      <h2 class="mb-4 text-xs font-medium uppercase tracking-wider text-dimmed">Chamadas, mais recentes primeiro</h2>
      <p v-if="!calls?.length" class="text-sm text-muted">Nenhuma chamada ainda.</p>
      <div v-for="g in callsByDay" :key="g.day" class="mb-6">
        <p class="mb-2 text-sm font-medium text-highlighted">{{ g.day }} <span class="ms-1 text-xs font-normal tabular-nums text-dimmed">{{ usd(g.total) }}</span></p>
        <div class="divide-y divide-default rounded-2xl ring-1 ring-default">
          <div v-for="c in g.list" :key="c.id">
            <button type="button" class="flex w-full flex-wrap items-center gap-2.5 px-4 py-2.5 text-left text-sm transition-colors hover:bg-elevated/40" @click="open = open === c.id ? null : c.id">
              <span class="size-2 shrink-0 rounded-full" :class="c.status === 'ok' ? 'bg-success' : 'bg-error'" />
              <span class="w-12 text-xs tabular-nums text-dimmed">{{ hhmm(c.ts) }}</span>
              <span class="rounded-md bg-elevated px-2 py-0.5 text-xs">{{ stageLabel[c.stage] ?? c.stage }}</span>
              <span v-if="c.downgraded" class="rounded-md bg-warning/15 px-2 py-0.5 text-xs text-warning">rebaixado</span>
              <NuxtLink v-if="c.capture_id" :to="`/e/${c.capture_id}`" class="min-w-0 max-w-72 truncate text-muted hover:text-primary" @click.stop>{{ c.capture_title ?? c.capture_id }}</NuxtLink>
              <span class="ms-auto text-xs tabular-nums text-dimmed">{{ (c.ms / 1000).toFixed(1) }}s</span>
              <span class="w-20 text-end font-medium tabular-nums">{{ usd(c.cost) }}</span>
              <UIcon name="i-lucide-chevron-down" class="size-4 text-dimmed transition-transform duration-300" :class="{ 'rotate-180': open === c.id }" />
            </button>
            <AnimatePresence>
              <Motion v-if="open === c.id || c.error || c.rationale" :initial="{ height: 0, opacity: 0 }" :animate="{ height: 'auto', opacity: 1 }" :exit="{ height: 0, opacity: 0 }"
                :transition="{ duration: .3, ease: [0.16, 1, 0.3, 1] }" class="overflow-hidden">
                <div class="space-y-1.5 px-4 pb-3 ps-[4.6rem] text-xs text-muted">
                  <p v-if="c.rationale" class="text-sm text-toned">{{ c.rationale }}</p>
                  <p v-if="c.error || c.budget_note" :class="c.error ? 'text-error' : 'text-warning'">{{ c.error || c.budget_note }}</p>
                  <template v-if="open === c.id">
                    <p><code>{{ c.model }}</code><span v-if="c.requested_model !== c.model"> (pedido: {{ c.requested_model }})</span> · entrada {{ c.input_tokens ?? '—' }} (cache {{ c.cached_tokens ?? 0 }}) · saída {{ c.output_tokens ?? '—' }} (raciocínio {{ c.reasoning_tokens ?? 0 }})<span v-if="c.audio_seconds"> · áudio {{ Math.round(c.audio_seconds) }}s</span></p>
                    <pre v-if="c.output" class="max-h-96 overflow-auto whitespace-pre-wrap rounded-xl bg-elevated p-3 font-mono">{{ JSON.stringify(c.output, null, 2) }}</pre>
                  </template>
                </div>
              </Motion>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
