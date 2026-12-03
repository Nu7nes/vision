<script setup lang="ts">
const toast = useToast()
const tab = usePersisted('review.tab', 'inference')
const tabs = [
  { label: 'Inferências', value: 'inference', icon: 'i-lucide-lightbulb' },
  { label: 'Perguntas', value: 'question', icon: 'i-lucide-circle-help' },
  { label: 'Fatos', value: 'fact', icon: 'i-lucide-badge-check' },
  { label: 'Irrelevantes', value: 'irrelevant', icon: 'i-lucide-archive' },
]
const irrelevant = computed(() => tab.value === 'irrelevant')
const { data: items, refresh } = await useFetch<any[]>('/api/items', {
  query: computed(() => irrelevant.value ? { relevance: 'irrelevante', status: 'auto' }
    : { kind: tab.value, ...(tab.value === 'fact' ? {} : { status: 'auto' }) }),
})
// itens antigos sem classificação (estimar não gasta nada)
const { data: pending, refresh: refreshPending } = await useFetch<any>('/api/items/classify', { method: 'POST', body: { dryRun: true } })
onAppEvent(['job.done', 'item.updated', 'classify.progress', 'classify.done'], debounce(() => { refresh(); refreshPending() }, 400))
onAppEvent('classify.done', e => toast.add({ title: 'Classificação concluída', description: `${e.done} itens · ${e.irrelevant} marcados como cotidiano · US$${(e.cost ?? 0).toFixed(4)}`, color: 'success', icon: 'i-lucide-archive' }))
onAppEvent('classify.failed', e => toast.add({ title: 'Classificação falhou', description: e.error, color: 'error' }))

const leftWith = reactive<Record<string, string>>({}) // confirmado sai para a direita, rejeitado para a esquerda
const focus = ref(false)
const { data: counts, refresh: refreshCounts } = useFetch<any>('/api/counts', { server: false, default: () => ({}) })
onAppEvent(['item.updated', 'job.done', 'classify.done'], debounce(() => refreshCounts(), 500))
const countOf = (t: string) => ({ inference: counts.value.inference, question: counts.value.question, irrelevant: counts.value.irrelevant } as Record<string, number>)[t] ?? 0
const HINT: Record<string, string> = {
  inference: 'O que a IA deduziu sem estar escrito. Confirme, corrija ou rejeite.',
  question: 'Dúvidas que ficaram em aberto nas conversas. Marque como resolvidas quando souber.',
  fact: 'O que foi dito explicitamente. Corrija se algo foi entendido errado.',
  irrelevant: 'A IA achou que estes itens são do dia a dia. Resgate o que importa; o resto pode descartar.',
}
const confirmClassify = ref(false)
const busy = ref(false)
const fail = (e: any) => toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
async function classify() {
  busy.value = true
  try {
    await $fetch('/api/items/classify', { method: 'POST', body: {} })
    confirmClassify.value = false
    toast.add({ title: 'Classificando…', description: 'Os itens vão aparecendo conforme cada lote termina.', icon: 'i-lucide-loader' })
  } catch (e) { fail(e) } finally { busy.value = false }
}
async function discardAll() {
  busy.value = true
  try { await $fetch('/api/items/bulk', { method: 'PATCH', body: { ids: items.value!.map(i => i.id), status: 'rejected' } }); await refresh() }
  catch (e) { fail(e) } finally { busy.value = false }
}
</script>

<template>
  <ItemQueue v-if="focus && items?.length" :items="items" :irrelevant="irrelevant" @close="focus = false; refresh()" @changed="refresh()" />
  <div v-else class="flex gap-10 -mt-2">
  <!-- ======== seções (como a lateral da wiki) ======== -->
  <aside class="hidden md:block w-56 shrink-0">
    <div class="sticky top-20 space-y-1">
      <p class="px-2.5 pb-2 text-[11px] font-medium uppercase tracking-wider text-dimmed">Revisar</p>
      <button v-for="t in tabs" :key="t.value" type="button" class="relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors"
        :class="tab === t.value ? 'text-highlighted' : 'text-muted hover:text-default hover:bg-elevated/50'" @click="tab = t.value">
        <Motion v-if="tab === t.value" layout-id="review-pill" :transition="{ type: 'spring', stiffness: 420, damping: 34 }" class="absolute inset-0 rounded-lg bg-elevated" />
        <UIcon :name="t.icon" class="relative size-4" />
        <span class="relative flex-1 text-left">{{ t.label }}</span>
        <span v-if="countOf(t.value)" class="relative text-xs tabular-nums text-dimmed">{{ countOf(t.value) }}</span>
      </button>
      <div class="pt-4">
        <UButton block icon="i-lucide-layers" :disabled="!(items?.length && tab !== 'fact')" :label="`Revisar um por um`" @click="focus = true" />
        <p class="mt-2 px-1 text-xs text-dimmed">Cartões com teclado: <kbd>C</kbd> confirma, <kbd>R</kbd> rejeita, <kbd>X</kbd> corrige.</p>
      </div>
    </div>
  </aside>

  <section class="min-w-0 flex-1">
  <h1 class="mb-1 text-3xl font-semibold tracking-tight text-highlighted">{{ tabs.find(t => t.value === tab)?.label }}</h1>
  <p class="mb-6 text-sm text-muted">{{ HINT[tab] }}</p>
  <UTabs v-model="tab" :items="tabs" :content="false" class="mb-4 md:hidden" />
  <UAlert v-if="pending?.items" class="mb-4" color="info" variant="subtle" icon="i-lucide-tags"
    :title="`${pending.items} itens ainda sem classificação de relevância`"
    description="Foram extraídos antes da separação entre conhecimento e cotidiano. A IA classifica; o que for cotidiano vai para Irrelevantes para você confirmar."
    :actions="[{ label: `Classificar (~US$${pending.cost.toFixed(4)})`, icon: 'i-lucide-tags', onClick: () => { confirmClassify = true } }]" />


  <div v-if="irrelevant && items?.length" class="flex flex-wrap items-center gap-2 mb-3 text-sm text-muted">
    <UButton class="ms-auto" size="sm" color="neutral" variant="soft" icon="i-lucide-trash-2" :label="`Descartar os ${items.length} da lista`" :loading="busy" @click="discardAll" />
  </div>

  <UCard v-if="items?.length" :ui="{ body: 'py-0 sm:py-0' }">
    <div class="divide-y divide-default">
      <AnimatePresence :initial="false">
        <Motion v-for="(it, i) in items" :key="it.id" layout :transition="{ type: 'spring', stiffness: 400, damping: 36 }"
          :initial="{ opacity: 0, y: 10 }" :animate="{ opacity: 1, y: 0, transition: { delay: Math.min(i, 12) * .03 } }"
          :exit="{ opacity: 0, x: leftWith[it.id] === 'confirmed' ? 60 : -60, height: 0, transition: { duration: .28 } }" class="overflow-hidden">
          <ItemRow :item="it" :irrelevant="irrelevant" :link="`/e/${it.capture_id}`" @changed="st => { leftWith[it.id] = st; refresh() }" />
        </Motion>
      </AnimatePresence>
    </div>
  </UCard>
  <UEmpty v-else icon="i-lucide-party-popper" title="Nada pendente aqui" />

  <UModal v-model:open="confirmClassify" title="Classificar itens antigos">
    <template #body>
      <p v-if="pending" class="text-sm">
        {{ pending.items }} itens em {{ pending.batches }} chamada(s) com {{ pending.model }}. Custo estimado: <strong>~US${{ pending.cost.toFixed(4) }}</strong>.
        Nada é apagado: o cotidiano vai para Irrelevantes e você decide.
      </p>
    </template>
    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton color="neutral" variant="ghost" label="Cancelar" @click="confirmClassify = false" />
        <UButton icon="i-lucide-check" label="Confirmar" :loading="busy" @click="classify" />
      </div>
    </template>
  </UModal>
  </section>
  </div>
</template>
