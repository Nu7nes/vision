<script setup lang="ts">
const toast = useToast()
const { data, refresh } = await useFetch<any>('/api/wiki')
onAppEvent(['wiki.changed', 'wiki.progress', 'wiki.done', 'wiki.failed'], debounce(() => refresh(), 300))

const KIND: Record<string, { label: string, icon: string }> = {
  pessoa: { label: 'Pessoas', icon: 'i-lucide-user' }, sistema: { label: 'Sistemas', icon: 'i-lucide-server' },
  processo: { label: 'Processos', icon: 'i-lucide-workflow' }, empresa: { label: 'Empresas', icon: 'i-lucide-building-2' },
  tema: { label: 'Temas', icon: 'i-lucide-tag' },
}
const pages = computed<any[]>(() => data.value?.pages ?? [])
const proposed = computed(() => pages.value.filter(p => p.status === 'proposed'))
const written = computed(() => pages.value.filter(p => p.status !== 'proposed'))
const drafts = computed(() => written.value.filter(p => p.status === 'draft').length)
const byKind = computed(() => Object.keys(KIND).map(k => ({ k, list: written.value.filter(p => p.kind === k) })).filter(g => g.list.length))
const writing = computed(() => data.value?.writing)
const stale = computed(() => written.value.filter(p => p.fresh > 0))

const selected = ref<string[]>([])
watch(proposed, (list) => { selected.value = selected.value.filter(s => list.some(p => p.slug === s)) })
const allSelected = computed({
  get: () => proposed.value.length > 0 && selected.value.length === proposed.value.length,
  set: (v: boolean) => { selected.value = v ? proposed.value.map(p => p.slug) : [] },
})

// ---- confirmação de custo (sempre antes de gastar) ----
const confirm = ref<{ title: string, detail: string, cost: number, model: string, run: () => Promise<void> } | null>(null)
const estimating = ref(false)
const running = ref(false)
const usd = (n: number) => `US$${n.toFixed(n < 0.01 ? 4 : 3)}`
const fail = (e: any) => toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })

async function askPlan() {
  estimating.value = true
  try {
    const est = await $fetch<any>('/api/wiki/plan', { method: 'POST', body: { dryRun: true } })
    confirm.value = { title: 'Propor páginas', detail: 'A IA lê a lista de pessoas, sistemas e temas citados e propõe quais páginas criar. Nada é escrito ainda: você escolhe depois.', ...est,
      run: async () => {
        const r = await $fetch<any>('/api/wiki/plan', { method: 'POST', body: {} })
        toast.add({ title: `${r.created.length} página(s) propostas`, description: r.rationale, color: 'success', icon: 'i-lucide-lightbulb', duration: 12000 })
      } }
  } catch (e) { fail(e) } finally { estimating.value = false }
}

async function askWrite(slugs: string[] | 'stale') {
  estimating.value = true
  const target = slugs === 'stale' ? { stale: true } : { slugs }
  try {
    const est = await $fetch<any>('/api/wiki/write', { method: 'POST', body: { ...target, dryRun: true } })
    confirm.value = slugs === 'stale'
      ? { title: `Atualizar ${est.pages} página(s)`, detail: `Envia só os ${est.items} itens novos junto com o texto atual. O que já está escrito é preservado; mudanças aparecem marcadas como "Mudou" para você revisar.`, ...est,
          run: async () => { await $fetch('/api/wiki/write', { method: 'POST', body: target }) } }
      : { title: `Escrever ${slugs.length} página(s)`, detail: `Usa ${est.items} itens de conhecimento como fonte. Cada frase cita de onde veio; você revisa e aprova cada página.`, ...est,
          run: async () => { await $fetch('/api/wiki/write', { method: 'POST', body: target }); selected.value = [] } }
    confirm.value.detail += ' Também entram até 20 itens parecidos por página que não citam o nome dela (busca por semelhança).'
      + (est.toIndex ? ` Antes, indexa ${est.toIndex} item(ns) ainda sem vetor (~US$${est.indexing.toFixed(4)}, incluído).` : '')
  } catch (e) { fail(e) } finally { estimating.value = false }
}

async function go() {
  if (!confirm.value) return
  running.value = true
  try { await confirm.value.run(); confirm.value = null; refresh() } catch (e) { fail(e) } finally { running.value = false }
}

async function discard(slug: string) {
  try { await $fetch(`/api/wiki/pages/${slug}`, { method: 'DELETE' }); refresh() } catch (e) { fail(e) }
}
</script>

<template>
  <div>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center gap-2">
      <div>
        <h1 class="text-3xl font-semibold tracking-tight text-highlighted">Wiki</h1>
        <p class="text-sm text-muted">Páginas escritas pela IA a partir dos fatos extraídos. Toda frase cita a fonte; nada fica aprovado sem você.</p>
      </div>
      <UButton class="ms-auto" icon="i-lucide-lightbulb" label="Propor páginas" variant="soft" :loading="estimating" :disabled="!!writing" @click="askPlan" />
    </div>

    <UAlert v-if="writing" color="primary" variant="subtle" icon="i-lucide-loader"
      :title="`Escrevendo ${writing.done + writing.failed + 1} de ${writing.slugs.length}: ${writing.current ?? ''}`"
      :description="`US$${writing.cost.toFixed(4)} até agora`" />

    <!-- propostas -->
    <UCard v-if="proposed.length">
      <template #header>
        <div class="flex flex-wrap items-center gap-3">
          <UCheckbox v-model="allSelected" />
          <div>
            <p class="font-medium">{{ proposed.length }} página(s) propostas</p>
            <p class="text-xs text-muted">Escolha o que vale a pena escrever. As outras você pode descartar.</p>
          </div>
          <UButton class="ms-auto" icon="i-lucide-pen-line" :label="`Escrever ${selected.length || ''}`" :disabled="!selected.length || !!writing"
            :loading="estimating" @click="askWrite(selected)" />
        </div>
      </template>
      <div class="divide-y divide-default -my-2">
        <label v-for="p in proposed" :key="p.slug" class="flex items-start gap-3 py-2 cursor-pointer">
          <UCheckbox class="pt-0.5"
            :model-value="selected.includes(p.slug)" @update:model-value="(v: any) => selected = v ? [...selected, p.slug] : selected.filter(s => s !== p.slug)" />
          <UIcon :name="KIND[p.kind]?.icon ?? 'i-lucide-file'" class="size-4 mt-0.5 text-muted shrink-0" />
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium">{{ p.title }}</p>
            <p class="text-xs text-muted">{{ p.summary }}</p>
            <p v-if="p.aliases.length > 1" class="text-xs text-dimmed mt-0.5">também como: {{ p.aliases.filter((a: string) => a !== p.title).join(' · ') }}</p>
          </div>
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-x" aria-label="Descartar" @click.prevent="discard(p.slug)" />
        </label>
      </div>
    </UCard>

    <!-- páginas escritas -->
    <div v-if="written.length" class="space-y-5">
      <UAlert v-if="stale.length" color="info" variant="subtle" icon="i-lucide-sparkle"
        :title="`${stale.length} página(s) com informação nova`"
        :description="stale.map(p => `${p.title} (${p.fresh})`).join(' · ')"
        :actions="[{ label: 'Atualizar', icon: 'i-lucide-refresh-cw', loading: estimating, disabled: !!writing, onClick: () => askWrite('stale') }]" />
      <NuxtLink v-if="drafts" to="/wiki/review"
        class="group flex items-center gap-4 rounded-2xl bg-primary/10 ring-1 ring-primary/30 px-5 py-4 hover:bg-primary/15 transition-colors">
        <div class="grid size-10 place-items-center rounded-full bg-primary/20"><UIcon name="i-lucide-file-pen" class="size-5 text-primary" /></div>
        <div class="flex-1">
          <p class="font-medium text-highlighted">{{ drafts }} rascunho(s) para revisar</p>
          <p class="text-sm text-muted">Um por vez, pelo teclado: <kbd>A</kbd> aprova · <kbd>D</kbd> descarta · <kbd>→</kbd> pula</p>
        </div>
        <span class="flex items-center gap-1 text-sm font-medium text-primary">Começar <UIcon name="i-lucide-arrow-right" class="transition-transform group-hover:translate-x-1" /></span>
      </NuxtLink>
      <section v-for="g in byKind" :key="g.k">
        <h2 class="text-sm font-semibold text-muted mb-2 flex items-center gap-1.5"><UIcon :name="KIND[g.k].icon" /> {{ KIND[g.k].label }}</h2>
        <div class="grid gap-2 sm:grid-cols-2">
          <NuxtLink v-for="p in g.list" :key="p.slug" :to="`/wiki/${p.slug}`"
            class="group rounded-2xl bg-default ring-1 ring-default p-4 hover:ring-accented hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5 transition-all duration-300">
            <div class="flex items-center gap-2">
              <span class="font-medium text-highlighted">{{ p.title }}</span>
              <UBadge v-if="p.fresh" color="info" variant="subtle" size="sm" :label="`${p.fresh} novos`" class="ms-auto" />
              <UBadge v-if="p.status === 'draft'" color="warning" variant="subtle" size="sm" label="rascunho" :class="{ 'ms-auto': !p.fresh }" />
              <UBadge v-else color="success" variant="subtle" size="sm" icon="i-lucide-check" label="aprovada" :class="{ 'ms-auto': !p.fresh }" />
            </div>
            <p class="text-xs text-muted mt-1 line-clamp-2">{{ p.summary }}</p>
            <p class="text-xs text-dimmed mt-1">{{ p.sources.length }} fontes</p>
          </NuxtLink>
        </div>
      </section>
    </div>

    <div v-if="!pages.length" class="text-center py-12 text-muted">
      <UIcon name="i-lucide-book-open" class="size-10 mb-2" />
      <p>Nenhuma página ainda. Clique em <strong>Propor páginas</strong> para a IA sugerir a estrutura.</p>
    </div>

    <UModal :open="!!confirm" :title="confirm?.title" @update:open="(v: boolean) => { if (!v) confirm = null }">
      <template #body>
        <div v-if="confirm" class="space-y-3 text-sm">
          <p>{{ confirm.detail }}</p>
          <p>Custo estimado com {{ confirm.model }}: <strong>~{{ usd(confirm.cost) }}</strong></p>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="confirm = null" />
          <UButton icon="i-lucide-check" label="Confirmar" :loading="running" @click="go" />
        </div>
      </template>
    </UModal>
  </div>
  </div>
</template>
