<script setup lang="ts">
import { outline } from '~~/server/lib/wiki'
const route = useRoute()
const router = useRouter()
const toast = useToast()
const slug = computed(() => String(route.params.slug))
const { data, refresh, error } = await useFetch<any>(() => `/api/wiki/pages/${slug.value}`)
onAppEvent(['wiki.changed', 'wiki.done'], debounce(() => refresh(), 300))

const p = computed(() => data.value?.page)
const busy = ref(false)
const showPrevious = ref(false)
const KIND: Record<string, { label: string, icon: string }> = {
  pessoa: { label: 'Pessoa', icon: 'i-lucide-user-round' }, sistema: { label: 'Sistema', icon: 'i-lucide-server' }, processo: { label: 'Processo', icon: 'i-lucide-workflow' },
  empresa: { label: 'Empresa', icon: 'i-lucide-building-2' }, tema: { label: 'Tema', icon: 'i-lucide-hash' },
}
// índice da página + seção visível agora
const toc = computed(() => p.value?.body ? outline(p.value.body) : [])
const active = ref<string | null>(null)
let spy: IntersectionObserver | null = null
function watchHeadings() {
  spy?.disconnect()
  if (!import.meta.client) return
  spy = new IntersectionObserver((es) => { if (!locked) for (const e of es) if (e.isIntersecting) active.value = e.target.id }, { rootMargin: '-80px 0px -70% 0px' })
  nextTick(() => toc.value.forEach(h => { const el = document.getElementById(h.id); if (el) spy!.observe(el) }))
}
onMounted(watchHeadings)
watch(toc, watchHeadings)
onBeforeUnmount(() => spy?.disconnect())
// índice: rola suavemente até a seção e dá um destaque rápido no título
let lock: ReturnType<typeof setTimeout> | undefined
function goTo(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  active.value = id
  locked = true
  clearTimeout(lock); lock = setTimeout(() => { locked = false }, 900)
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  history.replaceState(null, '', `#${id}`)
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash')
}
let locked = false
const STATUS: Record<string, { label: string, cls: string }> = {
  draft: { label: 'Rascunho', cls: 'bg-warning/15 text-warning' }, approved: { label: 'Aprovada', cls: 'bg-success/15 text-success' }, proposed: { label: 'Proposta', cls: 'bg-info/15 text-info' },
}
const fail = (e: any) => toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })

async function act(action: 'approve' | 'revert') {
  busy.value = true
  try { await $fetch(`/api/wiki/pages/${slug.value}`, { method: 'PATCH', body: { action } }); await refresh() } catch (e) { fail(e) } finally { busy.value = false }
}
async function discard() {
  busy.value = true
  try { await $fetch(`/api/wiki/pages/${slug.value}`, { method: 'DELETE' }); router.push('/wiki') } catch (e) { fail(e) } finally { busy.value = false }
}
// reescrever: estima e confirma antes
const estimate = ref<{ cost: number, model: string, items: number } | null>(null)
async function askRewrite() {
  busy.value = true
  try { estimate.value = await $fetch<any>('/api/wiki/write', { method: 'POST', body: { slugs: [slug.value], dryRun: true } }) } catch (e) { fail(e) } finally { busy.value = false }
}
async function rewrite() {
  busy.value = true
  try {
    await $fetch('/api/wiki/write', { method: 'POST', body: { slugs: [slug.value] } })
    estimate.value = null
    toast.add({ title: 'Reescrevendo…', description: 'O rascunho aparece aqui quando ficar pronto.', icon: 'i-lucide-pen-line' })
  } catch (e) { fail(e) } finally { busy.value = false }
}

// ---------- edição no próprio documento ----------
const editing = ref(false)
const draft = ref('')
const draftTitle = ref('')
const { data: tree } = useNuxtData<any>('wiki-tree')
const linkable = computed(() => ((tree.value?.pages ?? []) as any[]).filter(x => x.status !== 'proposed' && x.slug !== slug.value))
const dirty = computed(() => editing.value && (draft.value.trim() !== (p.value?.body ?? '').trim() || draftTitle.value !== p.value?.title))
function startEdit() {
  draft.value = p.value?.body ?? ''
  draftTitle.value = p.value?.title ?? ''
  editing.value = true
}
async function saveEdit() {
  if (!dirty.value) { editing.value = false; return }
  busy.value = true
  try {
    await $fetch(`/api/wiki/pages/${slug.value}`, { method: 'PATCH', body: { action: 'edit', markdown: draft.value, title: draftTitle.value } })
    await refresh()
    editing.value = false
    toast.add({ title: 'Página salva', description: 'Nas próximas atualizações a IA preserva o que você escreveu.', color: 'success', icon: 'i-lucide-check' })
  } catch (e) { fail(e) } finally { busy.value = false }
}
function cancelEdit() { editing.value = false }
function onKey(e: KeyboardEvent) {
  if (editing.value && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveEdit() }
  else if (editing.value && e.key === 'Escape' && !dirty.value) cancelEdit()
  else if (!editing.value && e.key.toLowerCase() === 'e' && !(e.target as HTMLElement)?.closest('input, textarea, [contenteditable]') && !e.ctrlKey && !e.metaKey && p.value?.body) { e.preventDefault(); startEdit() }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
const leaveTo = ref<string | null>(null)
onBeforeRouteLeave((to) => {
  if (!dirty.value || leaveTo.value === to.fullPath) return true
  leaveTo.value = to.fullPath
  return false
})
function leave(save: boolean) {
  const to = leaveTo.value!
  ;(save ? saveEdit() : Promise.resolve(editing.value = false)).then(() => { if (!dirty.value) router.push(to); else leaveTo.value = null })
}
watch(slug, () => { editing.value = false })
</script>

<template>
  <div>
    <div v-if="error" class="py-20 text-center text-muted">Página não encontrada.</div>
    <div v-else-if="p" :key="p.slug" class="flex gap-10">
      <article class="min-w-0 flex-1 max-w-3xl">
        <!-- cabeçalho -->
        <div class="rise flex items-center gap-1.5 text-xs text-dimmed">
          <NuxtLink to="/wiki" class="hover:text-default transition-colors">Wiki</NuxtLink>
          <UIcon name="i-lucide-chevron-right" class="size-3" /><span>{{ KIND[p.kind]?.label ?? p.kind }}</span>
        </div>
        <div class="rise mt-6 grid size-14 place-items-center rounded-2xl bg-elevated ring-1 ring-default" style="--i: 1">
          <UIcon :name="KIND[p.kind]?.icon ?? 'i-lucide-file-text'" class="size-7 text-muted" />
        </div>
        <input v-if="editing" v-model="draftTitle" class="mt-4 w-full bg-transparent text-4xl font-semibold tracking-tight text-highlighted outline-none placeholder:text-dimmed" placeholder="Sem título">
        <h1 v-else class="rise mt-4 text-4xl font-semibold tracking-tight text-highlighted" style="--i: 2">{{ p.title }}</h1>

        <!-- propriedades, como no Notion -->
        <dl class="rise mt-5 grid grid-cols-[8rem_1fr] gap-y-1.5 text-sm" style="--i: 3">
          <dt class="flex items-center gap-2 text-dimmed"><UIcon name="i-lucide-circle-dot" class="size-3.5" />Status</dt>
          <dd><span class="rounded-md px-2 py-0.5 text-xs font-medium" :class="STATUS[p.status]?.cls">{{ STATUS[p.status]?.label }}</span></dd>
          <template v-if="p.aliases.length > 1">
            <dt class="flex items-center gap-2 text-dimmed"><UIcon name="i-lucide-tags" class="size-3.5" />Também</dt>
            <dd class="flex flex-wrap gap-1"><span v-for="a in p.aliases.filter((a: string) => a !== p.title)" :key="a" class="rounded-md bg-elevated px-2 py-0.5 text-xs">{{ a }}</span></dd>
          </template>
          <dt class="flex items-center gap-2 text-dimmed"><UIcon name="i-lucide-quote" class="size-3.5" />Fontes</dt>
          <dd class="text-muted">{{ p.sources.length }} itens<span v-if="p.fresh" class="text-primary"> · +{{ p.fresh }} novos</span></dd>
          <dt class="flex items-center gap-2 text-dimmed"><UIcon name="i-lucide-clock" class="size-3.5" />Atualizada</dt>
          <dd class="text-muted">{{ fmtDate(p.updated) }}<span v-if="p.edited" class="text-dimmed"> · editada por você</span></dd>
        </dl>

        <!-- revisão -->
        <div v-if="p.status === 'draft'" class="rise mt-6 flex flex-wrap items-center gap-3 rounded-2xl bg-warning/10 px-4 py-3" style="--i: 4">
          <UIcon name="i-lucide-file-pen" class="size-5 text-warning" />
          <div class="min-w-0 flex-1 text-sm">
            <p class="font-medium text-highlighted">Rascunho escrito pela IA</p>
            <p class="text-muted">{{ p.quality?.uncited ? `${p.quality.uncited} de ${p.quality.sentences} frases sem citação.` : 'Todas as frases têm citação.' }}{{ p.quality?.invalid ? ` ${p.quality.invalid} citação(ões) inventada(s) removidas.` : '' }}</p>
          </div>
          <UButton v-if="p.previous" color="neutral" variant="ghost" size="sm" label="Manter a aprovada" :disabled="busy" @click="act('revert')" />
          <UButton color="success" size="sm" icon="i-lucide-check" label="Aprovar" :loading="busy" @click="act('approve')" />
        </div>
        <div v-if="p.status === 'proposed'" class="rise mt-6 flex flex-wrap items-center gap-3 rounded-2xl bg-info/10 px-4 py-3" style="--i: 4">
          <UIcon name="i-lucide-lightbulb" class="size-5 text-info" />
          <p class="min-w-0 flex-1 text-sm text-muted">{{ p.summary }}</p>
          <UButton size="sm" icon="i-lucide-pen-line" label="Escrever" :loading="busy" @click="askRewrite" />
        </div>

        <hr class="my-8 border-default">
        <WikiEditor v-if="editing" v-model="draft" :pages="linkable" :citations="data.citations" />
        <WikiContent v-else-if="p.body" :markdown="p.body" :citations="data.citations" :existing="data.existing" animate large />

        <div v-if="p.previous" class="mt-10">
          <USwitch v-model="showPrevious" size="xs" label="mostrar versão aprovada anterior" />
          <div v-if="showPrevious" class="mt-3 rounded-2xl bg-elevated/40 p-5 opacity-80">
            <WikiContent :markdown="p.previous" :citations="data.citations" :existing="data.existing" />
          </div>
        </div>

        <!-- mencionado em -->
        <div v-if="data.backlinks?.length" class="mt-12">
          <p class="mb-2 text-xs font-medium uppercase tracking-wider text-dimmed">Mencionada em</p>
          <div class="flex flex-wrap gap-2">
            <NuxtLink v-for="b in data.backlinks" :key="b.slug" :to="`/wiki/${b.slug}`"
              class="flex items-center gap-2 rounded-xl bg-elevated/50 px-3 py-1.5 text-sm hover:bg-elevated hover:-translate-y-0.5 transition-all">
              <UIcon :name="KIND[b.kind]?.icon ?? 'i-lucide-file-text'" class="size-3.5 text-muted" />{{ b.title }}
            </NuxtLink>
          </div>
        </div>

        <div class="mt-12 flex flex-wrap items-center gap-2 border-t border-default pt-4 text-xs text-dimmed">
          <span>{{ p.model }}</span>
          <UButton v-if="p.status !== 'proposed' && p.fresh" class="ms-auto" size="xs" variant="soft" icon="i-lucide-refresh-cw" :label="`Atualizar com ${p.fresh} item(ns) novo(s)`" :loading="busy" @click="askRewrite" />
          <span v-else-if="p.status !== 'proposed'" class="ms-auto">em dia com os fatos</span>
          <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" label="Descartar página" :class="{ 'ms-auto': p.status === 'proposed' }" @click="discard" />
        </div>
      </article>

      <!-- barra de edição -->
      <Teleport to="body">
        <Transition enter-from-class="opacity-0 translate-y-6" leave-to-class="opacity-0 translate-y-6" enter-active-class="transition duration-500 ease-[var(--ease-out-expo)]" leave-active-class="transition duration-200">
          <div v-if="p.body || editing" class="fixed bottom-6 left-1/2 z-40 -translate-x-1/2">
            <div class="flex items-center gap-1 rounded-2xl bg-default/90 p-1.5 shadow-xl ring-1 ring-default backdrop-blur">
              <template v-if="editing">
                <span class="px-3 text-xs text-muted"><kbd>/</kbd> blocos · <kbd>[[</kbd> páginas</span>
                <UButton color="neutral" variant="ghost" label="Cancelar" @click="cancelEdit" />
                <UButton icon="i-lucide-check" :loading="busy" :disabled="!dirty" @click="saveEdit">Salvar <kbd class="ms-1">Ctrl S</kbd></UButton>
              </template>
              <UButton v-else color="neutral" variant="ghost" icon="i-lucide-pencil" @click="startEdit">Editar <kbd class="ms-1">E</kbd></UButton>
            </div>
          </div>
        </Transition>
      </Teleport>

      <!-- índice -->
      <aside v-if="toc.length > 2 && !editing" class="hidden xl:block w-52 shrink-0">
        <nav class="sticky top-24 space-y-0.5 text-[13px]">
          <p class="mb-2 text-[11px] font-medium uppercase tracking-wider text-dimmed">Nesta página</p>
          <a v-for="h in toc" :key="h.id" :href="`#${h.id}`" @click.prevent="goTo(h.id)" class="relative block truncate rounded-md py-1 transition-colors"
            :class="[h.level === 3 ? 'ps-5' : 'ps-2.5', active === h.id ? 'text-highlighted' : 'text-dimmed hover:text-default']">
            <Motion v-if="active === h.id" layout-id="toc-dot" :transition="{ type: 'spring', stiffness: 500, damping: 36 }" class="absolute start-0 top-1/2 -mt-[3px] size-1.5 rounded-full bg-primary" />
            {{ h.text }}
          </a>
        </nav>
      </aside>
    </div>

    <UModal :open="!!leaveTo && dirty" title="Alterações não salvas" description="Você editou esta página e ainda não salvou." @update:open="(v: boolean) => { if (!v) leaveTo = null }">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Continuar editando" @click="leaveTo = null" />
          <UButton color="error" variant="soft" label="Descartar" @click="leave(false)" />
          <UButton icon="i-lucide-check" label="Salvar e sair" :loading="busy" @click="leave(true)" />
        </div>
      </template>
    </UModal>

    <UModal :open="!!estimate" :title="`Escrever: ${p?.title}`" @update:open="(v: boolean) => { if (!v) estimate = null }">
      <template #body>
        <p v-if="estimate" class="text-sm">{{ (estimate as any).updates ? `Envia só os ${estimate.items} itens novos junto com o texto atual (o resto é preservado).` : `Usa ${estimate.items} itens como fonte.` }} Custo estimado com {{ estimate.model }}: <strong>~US${{ estimate.cost.toFixed(4) }}</strong></p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="estimate = null" />
          <UButton icon="i-lucide-check" label="Confirmar" :loading="busy" @click="rewrite" />
        </div>
      </template>
    </UModal>
  </div>
</template>
