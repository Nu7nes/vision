<script setup lang="ts">
// Correções e glossário: o que você corrigiu, o que a IA propõe ajustar por causa disso e as regras gerais da base.
const toast = useToast()
const { data: corrections, refresh } = await useFetch<any[]>('/api/corrections', { default: () => [] })
const { data: glossary, refresh: refreshGlossary } = await useFetch<any[]>('/api/glossary', { default: () => [] })
onAppEvent(['correction.reviewed', 'item.updated', 'glossary.changed'], debounce(() => { refresh(); refreshGlossary() }, 300))

const tab = usePersisted('corrections.tab', 'proposals')
const pending = computed(() => corrections.value.flatMap(c => (c.proposals ?? []).filter((p: any) => !p.decided).map((p: any) => ({ ...p, correction: c }))))
const tabs = computed(() => [
  { label: `Propostas${pending.value.length ? ` (${pending.value.length})` : ''}`, value: 'proposals', icon: 'i-lucide-git-compare' },
  { label: 'Correções', value: 'history', icon: 'i-lucide-history' },
  { label: `Glossário (${glossary.value.length})`, value: 'glossary', icon: 'i-lucide-book-a' },
])
const activity = useActivity()
const running = (id: string) => activity.value.tasks.some(t => t.id === `review-${id}`)
const fail = (e: any) => toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
const usd = (n: number) => `US$${n < 0.01 ? n.toFixed(4) : n.toFixed(3)}`
const fmt = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

// ---------- propostas ----------
const deciding = ref<string | null>(null)
async function decide(p: any, apply: boolean) {
  deciding.value = p.itemId
  try { await $fetch(`/api/corrections/${p.correction.id}/decide`, { method: 'POST', body: { itemId: p.itemId, apply } }); await refresh() } catch (e) { fail(e) } finally { deciding.value = null }
}
async function applyAll() {
  for (const p of [...pending.value]) await decide(p, true)
}
function onKey(e: KeyboardEvent) {
  if (tab.value !== 'proposals' || !pending.value.length || (e.target as HTMLElement)?.closest('input, textarea, [contenteditable]') || e.ctrlKey || e.metaKey) return
  const k = e.key.toLowerCase()
  if (k === 'a') decide(pending.value[0], true)
  else if (k === 'i') decide(pending.value[0], false)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
const ACTION: Record<string, { label: string, cls: string }> = {
  rewrite: { label: 'Reescrever', cls: 'bg-info/15 text-info' }, reject: { label: 'Descartar', cls: 'bg-error/10 text-error' },
}

// ---------- reavaliar uma correção antiga ----------
const est = ref<{ id: string, items: number, cost: number, model: string, sample: string[] } | null>(null)
const busy = ref(false)
async function askReview(c: any) {
  busy.value = true
  try { est.value = { id: c.id, ...(await $fetch<any>(`/api/corrections/${c.id}/review`, { method: 'POST', body: { dryRun: true } })) } } catch (e) { fail(e) } finally { busy.value = false }
}
async function runReview() {
  busy.value = true
  try {
    await $fetch(`/api/corrections/${est.value!.id}/review`, { method: 'POST', body: {} })
    est.value = null
    toast.add({ title: 'Reavaliando em segundo plano', description: 'Acompanhe em Em andamento. Aviso quando terminar.', icon: 'i-lucide-loader' })
  } catch (e) { fail(e) } finally { busy.value = false }
}

// ---------- glossário ----------
const editing = ref<{ id?: string, term: string, meaning: string } | null>(null)
async function saveTerm() {
  if (!editing.value?.term.trim() || !editing.value.meaning.trim()) return
  try { await $fetch('/api/glossary', { method: 'POST', body: editing.value }); editing.value = null; await refreshGlossary() } catch (e) { fail(e) }
}
async function removeTerm(id: string) {
  try { await $fetch(`/api/glossary/${id}`, { method: 'DELETE' }); await refreshGlossary() } catch (e) { fail(e) }
}
</script>

<template>
  <div class="space-y-8">
    <div class="rise">
      <h1 class="text-3xl font-semibold tracking-tight text-highlighted">Correções</h1>
      <p class="mt-1 text-muted">Quando a IA entende algo errado, corrija o item (botão <strong>Corrigir</strong> no Revisar). A correção vale como fato, pode virar regra do glossário e a IA propõe ajustar o que tinha o mesmo engano.</p>
    </div>

    <UTabs v-model="tab" :items="tabs" :content="false" />

    <!-- ======== propostas ======== -->
    <section v-if="tab === 'proposals'">
      <div v-if="pending.length" class="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
        <span><kbd>A</kbd> aplica · <kbd>I</kbd> ignora (o primeiro da lista)</span>
        <UButton class="ms-auto" size="sm" color="neutral" variant="soft" icon="i-lucide-check-check" :label="`Aplicar todas (${pending.length})`" @click="applyAll" />
      </div>
      <div class="space-y-3">
        <AnimatePresence :initial="false">
          <Motion v-for="p in pending" :key="p.correction.id + p.itemId" layout :initial="{ opacity: 0, y: 10 }" :animate="{ opacity: 1, y: 0 }"
            :exit="{ opacity: 0, x: 60, transition: { duration: .25 } }" :transition="{ type: 'spring', stiffness: 380, damping: 32 }"
            class="rounded-3xl bg-default p-5 ring-1 ring-default">
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="rounded-md px-2 py-0.5 font-medium" :class="ACTION[p.action]?.cls">{{ ACTION[p.action]?.label }}</span>
              <span class="truncate text-dimmed">por causa de: {{ p.correction.text }}</span>
            </div>
            <p class="mt-3 text-sm text-muted" :class="{ 'line-through decoration-error/40': true }">{{ p.original }}</p>
            <p v-if="p.action === 'rewrite'" class="mt-2 flex gap-2 text-[15px] text-highlighted"><UIcon name="i-lucide-arrow-right" class="mt-1 size-4 shrink-0 text-info" />{{ p.statement }}</p>
            <p class="mt-3 text-xs text-dimmed">{{ p.reason }}</p>
            <div class="mt-4 flex justify-end gap-2">
              <UButton size="sm" color="neutral" variant="ghost" label="Ignorar" :disabled="deciding === p.itemId" @click="decide(p, false)" />
              <UButton size="sm" :color="p.action === 'reject' ? 'error' : 'primary'" icon="i-lucide-check" :loading="deciding === p.itemId" :label="p.action === 'reject' ? 'Descartar item' : 'Aplicar'" @click="decide(p, true)" />
            </div>
          </Motion>
        </AnimatePresence>
      </div>
      <UEmpty v-if="!pending.length" icon="i-lucide-sparkles" title="Nenhuma proposta pendente" description="Quando você corrigir um item e pedir a reavaliação, as propostas aparecem aqui." />
    </section>

    <!-- ======== histórico ======== -->
    <section v-else-if="tab === 'history'" class="space-y-3">
      <div v-for="(c, i) in corrections" :key="c.id" class="rise rounded-3xl p-5 ring-1 ring-default" :style="{ '--i': Math.min(i, 10) }">
        <div class="flex flex-wrap items-center gap-2 text-xs text-dimmed">
          <span>{{ fmt(c.created) }}</span>
          <span v-if="c.term" class="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-primary">{{ c.term }}</span>
          <span v-if="c.proposals" class="ms-auto">{{ c.candidates?.length ?? 0 }} reavaliado(s) · {{ c.proposals.length }} proposta(s){{ c.reviewCost != null ? ` · ${usd(c.reviewCost)}` : '' }}</span>
        </div>
        <p class="mt-3 text-sm text-muted line-through decoration-error/40">{{ c.original }}</p>
        <p class="mt-1.5 text-[15px] text-highlighted">{{ c.text }}</p>
        <p v-if="c.proposals && !c.proposals.length" class="mt-3 flex items-center gap-1.5 text-xs text-success"><UIcon name="i-lucide-check" /> {{ c.candidates?.length ?? 0 }} reavaliado(s), nenhum precisou mudar</p>
        <p v-if="running(c.id)" class="mt-3 flex items-center gap-1.5 text-xs text-primary"><UIcon name="i-lucide-loader-circle" class="animate-spin" /> reavaliando em segundo plano…</p>
        <div v-else-if="!c.proposals" class="mt-4 flex justify-end">
          <UButton size="sm" variant="soft" icon="i-lucide-sparkles" label="Reavaliar itens afetados" :loading="busy" @click="askReview(c)" />
        </div>
      </div>
      <UEmpty v-if="!corrections.length" icon="i-lucide-history" title="Nenhuma correção ainda" />
    </section>

    <!-- ======== glossário ======== -->
    <section v-else>
      <div class="mb-4 flex items-center gap-3">
        <p class="text-sm text-muted">Regras que a IA segue em todas as análises (extração, wiki e perguntas).</p>
        <UButton class="ms-auto" size="sm" icon="i-lucide-plus" label="Novo termo" @click="editing = { term: '', meaning: '' }" />
      </div>
      <div class="divide-y divide-default rounded-3xl ring-1 ring-default">
        <div v-for="t in glossary" :key="t.id" class="group flex items-start gap-4 px-5 py-4">
          <span class="shrink-0 rounded-lg bg-elevated px-2.5 py-1 font-mono text-sm text-highlighted">{{ t.term }}</span>
          <p class="flex-1 pt-1 text-sm">{{ t.meaning }}</p>
          <div class="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" aria-label="Editar" @click="editing = { ...t }" />
            <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" aria-label="Remover" @click="removeTerm(t.id)" />
          </div>
        </div>
        <p v-if="!glossary.length" class="px-5 py-8 text-center text-sm text-muted">Vazio. Termos entram aqui ao corrigir um item com "vale para toda a base", ou pelo botão acima.</p>
      </div>
    </section>

    <!-- modais -->
    <UModal :open="!!editing" :title="editing?.id ? 'Editar termo' : 'Novo termo'" @update:open="(v: boolean) => { if (!v) editing = null }">
      <template #body>
        <div v-if="editing" class="space-y-3">
          <UFormField label="Termo"><UInput v-model="editing.term" class="w-full font-mono" placeholder="ex.: tbl_log_" autofocus /></UFormField>
          <UFormField label="Significado"><UTextarea v-model="editing.meaning" class="w-full" autoresize :rows="2" placeholder="ex.: prefixo das tabelas da logística (log = logística, não logs)" /></UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="editing = null" />
          <UButton icon="i-lucide-check" label="Salvar" @click="saveTerm" />
        </div>
      </template>
    </UModal>
    <UModal :open="!!est" title="Reavaliar itens afetados" @update:open="(v: boolean) => { if (!v) est = null }">
      <template #body>
        <div v-if="est" class="space-y-2 text-sm">
          <p v-if="est.items">{{ est.items }} item(ns) podem ter o mesmo engano. A IA propõe; você decide. ~<strong>{{ usd(est.cost) }}</strong> com {{ est.model }}.</p>
          <p v-else>Nenhum item afetado encontrado.</p>
          <ul class="text-muted"><li v-for="s in est.sample" :key="s" class="truncate">· {{ s }}</li></ul>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="est = null" />
          <UButton v-if="est?.items" icon="i-lucide-sparkles" label="Confirmar" :loading="busy" @click="runReview" />
        </div>
      </template>
    </UModal>
  </div>
</template>
