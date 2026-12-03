<script setup lang="ts">
// Tela inicial: conversar com a base (IA responde só com o que existe, citando) ou buscar texto.
// Cada conversa é uma sessão: as próximas perguntas levam o contexto dela.
const route = useRoute()
const router = useRouter()
const toast = useToast()

type Mode = 'ask' | 'find'
const mode = ref<Mode>(route.query.mode === 'find' ? 'find' : 'ask')
// lembra o último modo usado (a URL ainda manda quando vier com ?mode=)
const lastMode = usePersisted<Mode>('home.mode', 'ask')
onMounted(() => { if (!route.query.mode && !route.query.c && lastMode.value !== mode.value) mode.value = lastMode.value })
watch(mode, m => { lastMode.value = m })
const q = ref(route.query.mode === 'find' ? String(route.query.q ?? '') : '')
const input = ref<{ inputRef?: HTMLInputElement } | null>(null)
const focus = () => nextTick(() => input.value?.inputRef?.focus())

// ---------- conversas ----------
interface Hit { id: string, capture_id: string, kind: string, statement: string, quote?: string, created_at: string, title?: string }
interface Turn { q: string, found: boolean, answer: string, citations: Record<string, Hit>, related: Hit[], uncited: number, cost: number, ms: number, at: string }
interface SessionRow { id: string, title: string, updated: string, turns: number, found: boolean }

const { data: sessions, refresh: refreshSessions } = await useFetch<SessionRow[]>('/api/asks', { default: () => [] })
const sessionId = ref<string | null>(typeof route.query.c === 'string' ? route.query.c : null)
const turns = ref<Turn[]>([])
const freshAt = ref<string | null>(null) // só a resposta recém-chegada anima
const loadingSession = ref(false)

async function openSession(id: string | null) {
  sessionId.value = id
  freshAt.value = null
  router.replace({ query: id ? { c: id } : {} })
  if (!id) { turns.value = []; focus(); return }
  loadingSession.value = true
  try { turns.value = (await $fetch<any>(`/api/asks/${id}`)).turns } catch { turns.value = []; sessionId.value = null } finally { loadingSession.value = false }
  scrollToEnd()
  focus()
}

async function removeSession(id: string) {
  await $fetch(`/api/asks/${id}`, { method: 'DELETE' }).catch(() => {})
  if (sessionId.value === id) openSession(null)
  refreshSessions()
}

// ---------- perguntar ----------
const asking = ref<string | null>(null) // pergunta em andamento
const stage = ref(0)
const stages = ['Procurando nos seus fatos', 'Lendo o que encontrei', 'Escrevendo a resposta']
const { data: est } = await useFetch<any>('/api/ask')

const thread = ref<HTMLElement>()
function scrollToEnd() {
  nextTick(() => { const el = thread.value?.lastElementChild as HTMLElement | undefined; el?.scrollIntoView({ behavior: 'smooth', block: 'start' }) })
}

async function submitAsk() {
  const question = q.value.trim()
  if (!question || asking.value) return
  asking.value = question
  q.value = ''
  stage.value = 0
  const timer = setInterval(() => { stage.value = Math.min(stage.value + 1, stages.length - 1) }, 1400)
  scrollToEnd()
  try {
    const r = await $fetch<{ session: string, turn: Turn }>('/api/ask', { method: 'POST', body: { q: question, session: sessionId.value } })
    turns.value.push(r.turn)
    freshAt.value = r.turn.at
    if (sessionId.value !== r.session) { sessionId.value = r.session; router.replace({ query: { c: r.session } }) }
    refreshSessions()
    scrollToEnd()
  } catch (e: any) {
    q.value = question
    toast.add({ title: 'Não consegui perguntar', description: e.data?.message || e.message, color: 'error' })
  } finally {
    clearInterval(timer)
    asking.value = null
    focus()
  }
}

// ---------- buscar texto ----------
const results = ref<any[]>([])
const finding = ref(false)
async function runFind() {
  router.replace({ query: { mode: 'find', ...(q.value ? { q: q.value } : {}) } })
  if (!q.value.trim()) { results.value = []; return }
  finding.value = true
  try { results.value = await $fetch<any[]>('/api/search', { query: { q: q.value } }) } finally { finding.value = false }
}
let t: ReturnType<typeof setTimeout>
watch(q, () => { if (mode.value === 'find') { clearTimeout(t); t = setTimeout(runFind, 250) } })
watch(mode, (m) => {
  if (m === 'find') { q.value = ''; results.value = []; router.replace({ query: { mode: 'find' } }) }
  else router.replace({ query: sessionId.value ? { c: sessionId.value } : {} })
  focus()
})
onMounted(() => { if (mode.value === 'find' && q.value) runFind() })
const submit = () => mode.value === 'ask' ? submitAsk() : runFind()

// atalhos: "/" foca
function onKey(e: KeyboardEvent) {
  const typing = (e.target as HTMLElement)?.closest('input, textarea, [contenteditable]')
  if (e.key === '/' && !typing) { e.preventDefault(); focus() }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

// sugestões a partir da wiki (sorteio só no navegador, para não quebrar a hidratação)
const { data: wiki } = await useFetch<any>('/api/wiki')
const seed = ref(0)
onMounted(() => { seed.value = Math.random() })
const suggestions = computed(() => {
  if (!seed.value) return []
  const pages: any[] = (wiki.value?.pages ?? []).filter((p: any) => p.kind !== 'pessoa' || p.status !== 'proposed')
  const tpl: Record<string, (t: string) => string> = {
    sistema: t => `Como funciona o ${t}?`, processo: t => `Como é feito o processo de ${t.toLowerCase()}?`,
    pessoa: t => `Pelo que ${t} é responsável?`, empresa: t => `Qual a relação com a ${t}?`, tema: t => `O que sei sobre ${t.toLowerCase()}?`,
  }
  return [...pages].sort(() => 0.5 - Math.random()).slice(0, 4).map(p => (tpl[p.kind] ?? tpl.tema)(p.title))
})
function useSuggestion(s: string) { q.value = s; submitAsk() }

const inSession = computed(() => mode.value === 'ask' && (turns.value.length > 0 || !!asking.value))
const usd = (n: number) => `US$${n < 0.001 ? n.toFixed(5) : n.toFixed(4)}`
const KIND: Record<string, { label: string, dot: string }> = {
  fact: { label: 'fato', dot: 'bg-success' }, inference: { label: 'inferência', dot: 'bg-warning' }, question: { label: 'pergunta em aberto', dot: 'bg-info' },
}
const fmtDay = (d: string) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
const ago = (d: string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000)
  if (m < 1) return 'agora'
  if (m < 60) return `${m} min`
  if (m < 1440) return `${Math.round(m / 60)} h`
  return new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}
const sidebar = ref(false) // no celular
const { show } = useSource()
const spring = { type: 'spring', stiffness: 380, damping: 32 } as const

// conversa aberta pela URL (?c=...) — por último: usa tudo que foi declarado acima
if (sessionId.value) await openSession(sessionId.value)
</script>

<template>
  <div class="flex gap-8 -mt-2">
    <!-- ======== conversas ======== -->
    <aside v-if="mode === 'ask'" class="shrink-0 w-56 hidden lg:block" :class="{ '!block fixed inset-0 z-40 w-full bg-default/95 p-4 backdrop-blur': sidebar }">
      <div class="sticky top-20 space-y-1">
        <button type="button" class="group flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium ring-1 ring-default hover:ring-primary/50 hover:bg-elevated/50 transition-all"
          @click="openSession(null); sidebar = false">
          <UIcon name="i-lucide-plus" class="size-4 transition-transform duration-300 group-hover:rotate-90" /> Nova conversa
        </button>
        <p v-if="sessions.length" class="px-3 pt-4 pb-1 text-xs font-medium uppercase tracking-wider text-dimmed">Conversas</p>
        <nav class="space-y-0.5 max-h-[calc(100vh-14rem)] overflow-y-auto -mx-1 px-1">
          <AnimatePresence :initial="false">
          <Motion v-for="s in sessions" :key="s.id" layout class="group/s relative" :transition="spring"
            :initial="{ opacity: 0, x: -12, scale: .97 }" :animate="{ opacity: 1, x: 0, scale: 1 }" :exit="{ opacity: 0, x: -24, height: 0, transition: { duration: .22 } }">
            <button type="button" class="relative flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors"
              :class="s.id === sessionId ? 'text-highlighted' : 'text-muted hover:text-default hover:bg-elevated/50'"
              @click="openSession(s.id); sidebar = false">
              <Motion v-if="s.id === sessionId" layout-id="session-pill" :transition="spring" class="absolute inset-0 rounded-lg bg-elevated" />
              <span class="relative flex-1 truncate">{{ s.title }}</span>
              <span class="relative text-[11px] text-dimmed group-hover/s:opacity-0 transition-opacity">{{ ago(s.updated) }}</span>
            </button>
            <button type="button" class="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-dimmed opacity-0 group-hover/s:opacity-100 hover:text-error transition-all"
              aria-label="Apagar conversa" @click="removeSession(s.id)">
              <UIcon name="i-lucide-trash-2" class="size-3.5" />
            </button>
          </Motion>
          </AnimatePresence>
        </nav>
      </div>
    </aside>

    <!-- ======== principal ======== -->
    <section class="flex-1 min-w-0">
      <!-- vazio: título grande -->
      <div class="transition-all duration-700 ease-[var(--ease-out-expo)]" :class="inSession || (mode === 'find' && q) ? 'pt-0' : 'pt-[12vh]'">
        <Transition enter-from-class="opacity-0 -translate-y-2" leave-to-class="opacity-0 -translate-y-2"
          enter-active-class="transition duration-500" leave-active-class="transition duration-200 absolute">
          <div v-if="!inSession && !(mode === 'find' && q)" class="mb-8 text-center">
            <h1 class="text-4xl sm:text-5xl font-semibold tracking-tight text-highlighted">
              {{ mode === 'ask' ? 'O que você quer saber?' : 'Encontrar nos documentos' }}
            </h1>
            <p class="mt-3 text-muted">
              {{ mode === 'ask' ? 'Respondo só com o que está na sua base, e mostro de onde veio cada frase.' : 'Busca direta no texto das capturas, extrações e wiki.' }}
            </p>
          </div>
        </Transition>

        <!-- ======== conversa ======== -->
        <div v-if="inSession" ref="thread" class="space-y-12 pb-40">
          <article v-for="(t, ti) in turns" :key="t.at" class="scroll-mt-24">
            <!-- pergunta -->
            <div class="flex justify-end">
              <p class="max-w-[85%] rounded-2xl rounded-br-md bg-elevated px-4 py-2.5 text-highlighted">{{ t.q }}</p>
            </div>

            <div class="mt-5">
              <!-- encontrou -->
              <template v-if="t.found">
                <WikiContent :markdown="t.answer" :citations="t.citations as any" :animate="t.at === freshAt" large />
                <p v-if="t.uncited" class="mt-3 text-xs text-warning flex items-center gap-1" :class="{ rise: t.at === freshAt }" :style="{ '--i': 6 }">
                  <UIcon name="i-lucide-triangle-alert" /> {{ t.uncited }} frase(s) sem fonte, leia com cuidado
                </p>
              </template>
              <!-- não encontrou -->
              <div v-else class="flex gap-4 rounded-2xl bg-elevated/50 p-5" :class="{ rise: t.at === freshAt }">
                <div class="grid size-10 shrink-0 place-items-center rounded-full bg-muted"><UIcon name="i-lucide-search-x" class="size-5 text-muted" /></div>
                <div>
                  <p class="font-medium text-highlighted">Não encontrei isso na sua base</p>
                  <p class="mt-1 text-sm text-muted">{{ t.answer }}</p>
                </div>
              </div>

              <!-- fontes (padding em cima: o cartão sobe no hover e não pode ser cortado pela rolagem) -->
              <div v-if="Object.keys(t.citations).length" class="mt-5">
                <p class="text-xs font-medium uppercase tracking-wider text-dimmed">Fontes</p>
                <div class="flex gap-2 overflow-x-auto -mx-1 px-1 pt-2 pb-3 snap-x">
                  <button v-for="(h, i) in Object.values(t.citations)" :key="h.id" type="button" @click="show(h.id)"
                    class="text-left snap-start shrink-0 w-64 rounded-xl ring-1 ring-default p-3 hover:ring-primary/50 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200"
                    :class="{ pop: t.at === freshAt }" :style="{ '--i': i + 3 }">
                    <div class="flex items-center gap-1.5 text-xs text-dimmed">
                      <span class="size-1.5 rounded-full" :class="KIND[h.kind]?.dot" /> {{ KIND[h.kind]?.label }} · {{ fmtDay(h.created_at) }}
                    </div>
                    <p class="mt-1.5 text-sm line-clamp-3">{{ h.statement }}</p>
                    <p v-if="h.title" class="mt-1.5 text-xs text-muted truncate">{{ h.title }}</p>
                  </button>
                </div>
              </div>

              <details v-if="t.related.length" class="group/rel">
                <summary class="cursor-pointer list-none text-sm text-muted hover:text-default inline-flex items-center gap-1">
                  <UIcon name="i-lucide-chevron-right" class="transition-transform group-open/rel:rotate-90" />
                  {{ t.found ? 'Também pode interessar' : 'O mais próximo que existe' }} ({{ t.related.length }})
                </summary>
                <ul class="mt-2 space-y-1.5 ps-5">
                  <li v-for="h in t.related" :key="h.id" class="text-sm">
                    <button type="button" class="text-left text-muted hover:text-highlighted transition-colors" @click="show(h.id)">{{ h.statement }}</button>
                  </li>
                </ul>
              </details>
              <p class="mt-3 text-[11px] text-dimmed font-mono">{{ ago(t.at) }} · {{ usd(t.cost) }} · {{ (t.ms / 1000).toFixed(1) }}s</p>
            </div>
          </article>

          <!-- pensando -->
          <article v-if="asking" class="scroll-mt-24">
            <div class="flex justify-end"><Motion as="p" :initial="{ opacity: 0, y: 24, scale: .92, originX: 1, originY: 1 }" :animate="{ opacity: 1, y: 0, scale: 1 }" :transition="spring"
              class="max-w-[85%] rounded-2xl rounded-br-md bg-elevated px-4 py-2.5 text-highlighted">{{ asking }}</Motion></div>
            <div class="mt-5 space-y-4">
              <div class="flex items-center gap-3 text-sm">
                <span class="relative flex size-2.5"><span class="absolute inset-0 rounded-full bg-primary animate-ping opacity-60" /><span class="relative size-2.5 rounded-full bg-primary" /></span>
                <Transition mode="out-in" enter-from-class="opacity-0 translate-y-1" leave-to-class="opacity-0 -translate-y-1"
                  enter-active-class="transition duration-300" leave-active-class="transition duration-200">
                  <span :key="stage" class="sheen font-medium">{{ stages[stage] }}…</span>
                </Transition>
              </div>
              <div class="space-y-2.5">
                <div v-for="(w, i) in ['92%', '78%', '85%', '40%']" :key="i" class="ghost h-3 rounded-full bg-elevated" :style="{ width: w, '--i': i }" />
              </div>
            </div>
          </article>
        </div>

        <!-- ======== campo (fixo embaixo durante a conversa) ======== -->
        <div :class="inSession ? 'fixed bottom-0 inset-x-0 z-30 pointer-events-none' : ''">
          <div :class="inSession ? 'mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 lg:ps-[18rem] pb-5 pt-10 bg-gradient-to-t from-[var(--ui-bg)] via-[var(--ui-bg)] to-transparent pointer-events-auto' : ''">
            <form @submit.prevent="submit">
              <div class="relative flex items-center gap-2 rounded-2xl bg-elevated/60 ring-1 ring-default px-2 py-2 shadow-sm transition-all duration-300 backdrop-blur
                          focus-within:ring-2 focus-within:ring-primary/60 focus-within:bg-default focus-within:shadow-lg focus-within:shadow-primary/5">
                <UButton class="lg:hidden" color="neutral" variant="ghost" icon="i-lucide-messages-square" aria-label="Conversas" @click="sidebar = true" />
                <!-- alternador com indicador deslizante (só fora da conversa) -->
                <div v-if="!inSession" class="relative grid grid-cols-2 shrink-0 rounded-xl bg-muted p-1 text-sm">
                  <button type="button" class="relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors"
                    :class="mode === 'ask' ? 'text-highlighted' : 'text-muted hover:text-default'" @click="mode = 'ask'">
                    <Motion v-if="mode === 'ask'" layout-id="mode-pill" :transition="spring" class="absolute inset-0 -z-10 rounded-lg bg-default shadow-sm" />
                    <UIcon name="i-lucide-message-circle-question" class="size-4" /> Perguntar
                  </button>
                  <button type="button" class="relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors"
                    :class="mode === 'find' ? 'text-highlighted' : 'text-muted hover:text-default'" @click="mode = 'find'">
                    <Motion v-if="mode === 'find'" layout-id="mode-pill" :transition="spring" class="absolute inset-0 -z-10 rounded-lg bg-default shadow-sm" />
                    <UIcon name="i-lucide-text-search" class="size-4" /> Buscar
                  </button>
                </div>
                <UInput ref="input" v-model="q" autofocus variant="none" size="xl" class="flex-1" :disabled="!!asking"
                  :placeholder="mode === 'find' ? 'palavras, &quot;frase exata&quot;, -excluir' : inSession ? 'Continue a conversa…' : 'Ex.: como funciona o fechamento de inventário?'"
                  @keydown.esc="q = ''" />
                <UButton v-if="mode === 'ask'" type="submit" size="lg" :loading="!!asking" :disabled="!q.trim()" icon="i-lucide-arrow-up"
                  class="rounded-xl transition-transform active:scale-95" aria-label="Perguntar" />
                <UIcon v-else-if="finding" name="i-lucide-loader" class="size-5 animate-spin text-muted me-3" />
              </div>
              <div class="mt-2 flex items-center justify-between gap-4 px-2 text-xs text-dimmed">
                <span v-if="inSession">As próximas perguntas usam o contexto desta conversa · <button type="button" class="underline-offset-2 hover:underline hover:text-default" @click="openSession(null)">nova conversa</button></span>
                <span v-else><kbd class="font-mono">/</kbd> foca · <kbd class="font-mono">Enter</kbd> {{ mode === 'ask' ? 'pergunta' : 'busca' }} · <kbd class="font-mono">Esc</kbd> limpa</span>
                <span v-if="mode === 'ask' && est" class="shrink-0">~{{ usd(est.perQuestion + est.indexing) }} por pergunta</span>
              </div>
            </form>
          </div>
        </div>

        <!-- sugestões -->
        <div v-if="!inSession && mode === 'ask' && suggestions.length" class="mt-8 flex flex-wrap justify-center gap-2">
          <Motion v-for="(s, i) in suggestions" :key="s" as="button" type="button"
            class="rounded-full ring-1 ring-default bg-default px-3.5 py-1.5 text-sm text-muted hover:text-highlighted hover:ring-primary/50 transition-colors"
            :initial="{ opacity: 0, y: 14, filter: 'blur(4px)' }" :animate="{ opacity: 1, y: 0, filter: 'blur(0px)' }"
            :transition="{ ...spring, delay: .15 + i * .06 }" :while-hover="{ y: -3, scale: 1.03 }" :while-press="{ scale: .96 }" @click="useSuggestion(s)">
            {{ s }}
          </Motion>
        </div>
      </div>

      <!-- ======== buscar ======== -->
      <div v-if="mode === 'find'" class="mt-6">
        <p v-if="q" class="text-xs text-dimmed mb-3">{{ results.length }} resultado(s)</p>
        <div class="space-y-2">
          <div v-for="(e, i) in results" :key="e.id" class="rise" :style="{ '--i': Math.min(i, 10) }"><EntryCard :e="e" /></div>
        </div>
      </div>
    </section>
  </div>
</template>
