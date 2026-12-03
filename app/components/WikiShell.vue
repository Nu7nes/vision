<script setup lang="ts">
// Moldura da wiki no estilo Notion: árvore de páginas à esquerda (com filtro) e o documento no meio.
// Ctrl/⌘+K abre qualquer página pelo teclado.
const route = useRoute()
const router = useRouter()
const { data, refresh } = await useFetch<any>('/api/wiki', { key: 'wiki-tree' })
onAppEvent(['wiki.changed', 'wiki.done'], debounce(() => refresh(), 300))

const KIND: Record<string, { label: string, icon: string }> = {
  sistema: { label: 'Sistemas', icon: 'i-lucide-server' }, processo: { label: 'Processos', icon: 'i-lucide-workflow' },
  tema: { label: 'Temas', icon: 'i-lucide-hash' }, pessoa: { label: 'Pessoas', icon: 'i-lucide-user-round' },
  empresa: { label: 'Empresas', icon: 'i-lucide-building-2' },
}
const filter = ref('')
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const pages = computed<any[]>(() => (data.value?.pages ?? []).filter((p: any) => p.status !== 'proposed'))
const tree = computed(() => Object.keys(KIND).map(k => ({
  k, ...KIND[k],
  list: pages.value.filter(p => p.kind === k && (!filter.value || norm(p.title).includes(norm(filter.value)) || p.aliases?.some((a: string) => norm(a).includes(norm(filter.value)))))
    .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')),
})).filter(g => g.list.length))
const closed = ref<Record<string, boolean>>({})
// a lateral lembra como você deixou (grupos abertos/fechados e filtro)
const KEY = 'vision.wiki.sidebar'
onMounted(() => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); closed.value = v.closed ?? {}; filter.value = v.filter ?? '' } catch {}
  watch([closed, filter], () => localStorage.setItem(KEY, JSON.stringify({ closed: closed.value, filter: filter.value })), { deep: true })
})
const current = computed(() => route.params.slug as string | undefined)
const drafts = computed(() => pages.value.filter(p => p.status === 'draft').length)

// abrir rápido
const palette = ref(false)
const groups = computed(() => [{
  id: 'pages', label: 'Páginas',
  items: pages.value.map(p => ({ label: p.title, suffix: p.aliases?.filter((a: string) => a !== p.title).join(' · '), icon: KIND[p.kind]?.icon, to: `/wiki/${p.slug}`, onSelect: () => { palette.value = false } })),
}])
function onKey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette.value = !palette.value }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
const spring = { type: 'spring', stiffness: 420, damping: 34 } as const
</script>

<template>
  <div class="flex gap-10 -mt-2">
    <!-- ======== árvore ======== -->
    <aside class="hidden md:block w-60 shrink-0">
      <div class="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col">
        <button type="button" class="mb-3 flex items-center gap-2 rounded-xl bg-elevated/60 px-3 py-2 text-sm text-muted ring-1 ring-default hover:text-default hover:ring-accented transition-all" @click="palette = true">
          <UIcon name="i-lucide-search" class="size-4" /> <span class="flex-1 text-left">Ir para página…</span> <kbd>Ctrl K</kbd>
        </button>
        <div class="mb-2 flex flex-col gap-0.5">
          <NuxtLink to="/wiki" class="relative flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors" :class="route.path === '/wiki' ? 'text-highlighted' : 'text-muted hover:text-default hover:bg-elevated/50'">
            <Motion v-if="route.path === '/wiki'" layout-id="wiki-pill" :transition="spring" class="absolute inset-0 rounded-lg bg-elevated" />
            <UIcon name="i-lucide-layout-grid" class="relative size-4" /><span class="relative">Visão geral</span>
          </NuxtLink>
          <NuxtLink v-if="drafts" to="/wiki/review" class="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-muted hover:text-default hover:bg-elevated/50 transition-colors">
            <UIcon name="i-lucide-file-pen" class="size-4" /> Revisar rascunhos
            <span class="ms-auto rounded-full bg-warning/15 px-1.5 text-[11px] font-medium tabular-nums text-warning">{{ drafts }}</span>
          </NuxtLink>
        </div>
        <UInput v-model="filter" size="sm" variant="ghost" icon="i-lucide-list-filter" placeholder="Filtrar" class="mb-1" :ui="{ base: 'rounded-lg' }" />
        <nav class="-mx-1 flex-1 overflow-y-auto px-1 pb-6">
          <div v-for="g in tree" :key="g.k" class="mt-3">
            <button type="button" class="group flex w-full items-center gap-1 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-dimmed hover:text-muted"
              @click="closed[g.k] = !closed[g.k]">
              <UIcon name="i-lucide-chevron-down" class="size-3 transition-transform duration-300" :class="{ '-rotate-90': closed[g.k] && !filter }" />
              {{ g.label }} <span class="ms-auto tabular-nums opacity-0 group-hover:opacity-100 transition-opacity">{{ g.list.length }}</span>
            </button>
            <AnimatePresence :initial="false">
              <Motion v-if="!closed[g.k] || filter" :initial="{ height: 0, opacity: 0 }" :animate="{ height: 'auto', opacity: 1 }" :exit="{ height: 0, opacity: 0 }"
                :transition="{ duration: .25, ease: [0.16, 1, 0.3, 1] }" class="overflow-hidden">
                <NuxtLink v-for="p in g.list" :key="p.slug" :to="`/wiki/${p.slug}`"
                  class="relative flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors"
                  :class="current === p.slug ? 'text-highlighted' : 'text-muted hover:text-default hover:bg-elevated/50'">
                  <Motion v-if="current === p.slug" layout-id="wiki-pill" :transition="spring" class="absolute inset-0 rounded-lg bg-elevated" />
                  <UIcon :name="g.icon" class="relative size-3.5 shrink-0 opacity-60" />
                  <span class="relative flex-1 truncate">{{ p.title }}</span>
                  <span v-if="p.status === 'draft'" class="relative size-1.5 rounded-full bg-warning" title="rascunho" />
                  <span v-else-if="p.fresh" class="relative text-[10px] tabular-nums text-primary" :title="`${p.fresh} itens novos`">+{{ p.fresh }}</span>
                </NuxtLink>
              </Motion>
            </AnimatePresence>
          </div>
          <p v-if="!tree.length" class="px-2.5 pt-4 text-sm text-dimmed">Nada com "{{ filter }}"</p>
        </nav>
      </div>
    </aside>

    <!-- ======== documento ======== -->
    <div class="min-w-0 flex-1">
      <slot />
    </div>

    <UModal v-model:open="palette" :ui="{ content: 'max-w-xl' }">
      <template #content>
        <UCommandPalette :groups="groups" placeholder="Abrir página…" class="h-96" @update:model-value="(i: any) => { if (i?.to) { router.push(i.to); palette = false } }" />
      </template>
    </UModal>
  </div>
</template>
