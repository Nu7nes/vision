<script setup lang="ts">
// Revisão em fila: um rascunho por vez, aprova/descarta pelo teclado e já passa para o próximo.
const toast = useToast()
const router = useRouter()
const { data: list, refresh } = await useFetch<any>('/api/wiki')
const queue = ref<string[]>(((list.value?.pages ?? []) as any[]).filter(p => p.status === 'draft').map(p => p.slug))
const total = queue.value.length
const index = ref(0)
const done = ref({ approved: 0, kept: 0, discarded: 0 })
// para onde o cartão sai: aprovar voa para a direita, descartar para a esquerda, pular desliza
type Leave = 'approve' | 'discard' | 'revert' | 'next' | 'prev'
const leaving = ref<Leave>('next')
const dir = leaving
const spring = { type: 'spring', stiffness: 300, damping: 30 } as const
const variants = {
  enter: (l: Leave) => ({ opacity: 0, x: l === 'prev' ? -60 : 60, scale: .98, filter: 'blur(6px)' }),
  center: { opacity: 1, x: 0, rotate: 0, scale: 1, filter: 'blur(0px)', transition: spring },
  exit: (l: Leave) => ({
    approve: { opacity: 0, x: 420, rotate: 6, scale: .96, transition: { duration: .35, ease: [0.4, 0, 1, 1] } },
    discard: { opacity: 0, x: -420, rotate: -6, scale: .96, transition: { duration: .35, ease: [0.4, 0, 1, 1] } },
    revert: { opacity: 0, y: 40, scale: .94, transition: { duration: .3 } },
    next: { opacity: 0, x: -60, filter: 'blur(6px)', transition: { duration: .18 } },
    prev: { opacity: 0, x: 60, filter: 'blur(6px)', transition: { duration: .18 } },
  }[l]),
}
// arrastar o cartão: passou do limite → decide
const dragX = useMotionValue(0)
const approveHint = useTransform(dragX, [30, 140], [0, 1])
const discardHint = useTransform(dragX, [-30, -140], [0, 1])
const tilt = useTransform(dragX, [-300, 300], [-4, 4])
function onDragEnd(_: any, info: { offset: { x: number }, velocity: { x: number } }) {
  const x = info.offset.x + info.velocity.x * 0.15
  if (x > 160) act('approve')
  else if (x < -160) act('discard')
}

const slug = computed(() => queue.value[index.value])
const { data, pending } = await useFetch<any>(() => `/api/wiki/pages/${slug.value ?? '_'}`, { immediate: !!slug.value, watch: [slug] })
const p = computed(() => (slug.value ? data.value?.page : null))
const busy = ref(false)
const reviewed = computed(() => done.value.approved + done.value.kept + done.value.discarded)

function go(delta: number) {
  dir.value = delta > 0 ? 'next' : 'prev'
  index.value = Math.max(0, Math.min(queue.value.length, index.value + delta))
}
async function act(kind: 'approve' | 'revert' | 'discard') {
  if (!slug.value || busy.value) return
  busy.value = true
  try {
    leaving.value = kind
    if (kind === 'discard') await $fetch(`/api/wiki/pages/${slug.value}`, { method: 'DELETE' })
    else await $fetch(`/api/wiki/pages/${slug.value}`, { method: 'PATCH', body: { action: kind } })
    done.value[kind === 'approve' ? 'approved' : kind === 'revert' ? 'kept' : 'discarded']++
    // tira da fila e mostra o próximo (que entra no mesmo índice)
    queue.value.splice(index.value, 1)
    if (index.value >= queue.value.length) index.value = queue.value.length
  } catch (e: any) {
    leaving.value = 'next'
    toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
  } finally { busy.value = false }
}

function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.closest('input, textarea, [contenteditable]') || e.ctrlKey || e.metaKey) return
  const k = e.key.toLowerCase()
  if (k === 'a') act('approve')
  else if (k === 'd' || e.key === 'Delete') act('discard')
  else if (k === 'v' && p.value?.previous) act('revert')
  else if (e.key === 'ArrowRight' || k === 'j') go(1)
  else if (e.key === 'ArrowLeft' || k === 'k') go(-1)
  else if (e.key === 'Escape') router.push('/wiki')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); refresh() })

const KIND: Record<string, string> = { pessoa: 'Pessoa', sistema: 'Sistema', processo: 'Processo', empresa: 'Empresa', tema: 'Tema' }
</script>

<template>
  <div class="space-y-6">
    <!-- topo: progresso -->
    <div class="flex items-center gap-4">
      <NuxtLink to="/wiki" class="text-sm text-muted hover:text-default flex items-center gap-1"><UIcon name="i-lucide-arrow-left" /> Wiki</NuxtLink>
      <div class="flex-1 h-1.5 rounded-full bg-elevated overflow-hidden">
        <div class="h-full rounded-full bg-primary transition-all duration-700 ease-[var(--ease-out-expo)]" :style="{ width: `${total ? (reviewed / total) * 100 : 100}%` }" />
      </div>
      <span class="text-sm tabular-nums text-muted">{{ reviewed }} / {{ total }}</span>
    </div>
    <p v-if="slug" class="-mt-3 text-center text-xs text-dimmed">arraste o cartão → para aprovar, ← para descartar</p>

    <!-- fim da fila -->
    <div v-if="!slug" class="rise py-20 text-center">
      <div class="pop mx-auto grid size-16 place-items-center rounded-full bg-success/10"><UIcon name="i-lucide-check-check" class="size-8 text-success" /></div>
      <h1 class="mt-5 text-2xl font-semibold text-highlighted">{{ total ? 'Fila revisada' : 'Nenhum rascunho para revisar' }}</h1>
      <p v-if="total" class="mt-2 text-muted">{{ done.approved }} aprovada(s) · {{ done.kept }} mantida(s) na versão anterior · {{ done.discarded }} descartada(s)
        <template v-if="queue.length"> · {{ queue.length }} pulada(s)</template></p>
      <div class="mt-6 flex justify-center gap-2">
        <UButton v-if="queue.length" variant="soft" icon="i-lucide-rotate-ccw" label="Voltar às puladas" @click="index = 0" />
        <UButton to="/wiki" color="neutral" variant="ghost" label="Ir para a wiki" />
      </div>
    </div>

    <!-- página atual: cartão que se arrasta (→ aprova, ← descarta) -->
    <div v-else class="relative">
      <AnimatePresence mode="wait" :custom="leaving">
        <Motion v-if="p && !pending" :key="slug" as="article" :custom="leaving" :variants="variants" initial="enter" animate="center" exit="exit"
          drag="x" :drag-snap-to-origin="true" :drag-elastic="0.6" :style="{ x: dragX, rotate: tilt }" @drag-end="onDragEnd"
          class="relative mb-32 rounded-3xl bg-default ring-1 ring-default shadow-[0_1px_0_rgb(0_0_0/.03),0_12px_40px_-12px_rgb(0_0_0/.12)] p-6 sm:p-10 cursor-grab active:cursor-grabbing touch-pan-y select-none">
          <!-- carimbos que aparecem conforme arrasta -->
          <Motion :style="{ opacity: approveHint }" class="pointer-events-none absolute inset-0 rounded-3xl ring-2 ring-success/60 bg-success/5" />
          <Motion :style="{ opacity: discardHint }" class="pointer-events-none absolute inset-0 rounded-3xl ring-2 ring-error/60 bg-error/5" />
          <Motion :style="{ opacity: approveHint }" class="pointer-events-none absolute top-6 right-6 rotate-6 rounded-xl bg-success px-3 py-1 text-sm font-semibold text-inverted">Aprovar</Motion>
          <Motion :style="{ opacity: discardHint }" class="pointer-events-none absolute top-6 left-6 -rotate-6 rounded-xl bg-error px-3 py-1 text-sm font-semibold text-inverted">Descartar</Motion>

          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span class="rounded-full bg-elevated px-2.5 py-0.5">{{ KIND[p.kind] ?? p.kind }}</span>
            <span>{{ p.sources.length }} fontes</span>
            <span v-if="p.previous" class="rounded-full bg-info/10 text-info px-2.5 py-0.5">atualização de página aprovada</span>
            <span v-if="p.quality?.uncited" class="text-warning">· {{ p.quality.uncited }} de {{ p.quality.sentences }} frases sem fonte</span>
          </div>
          <h1 class="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-highlighted">{{ p.title }}</h1>
          <p v-if="p.aliases.length > 1" class="mt-1 text-xs text-dimmed">também aparece como: {{ p.aliases.filter((a: string) => a !== p.title).join(' · ') }}</p>
          <div class="mt-6 select-text cursor-auto" @pointerdown.stop>
            <WikiContent :markdown="p.body" :citations="data.citations" :existing="data.existing" animate />
          </div>
        </Motion>
        <Motion v-else :key="'l' + slug" :initial="{ opacity: 0 }" :animate="{ opacity: 1 }" :exit="{ opacity: 0 }" class="space-y-3 rounded-3xl ring-1 ring-default p-10">
          <div v-for="i in 6" :key="i" class="ghost h-3 rounded-full bg-elevated" :style="{ width: `${95 - i * 8}%`, '--i': i }" />
        </Motion>
      </AnimatePresence>
      <!-- próximo da pilha, espiando por baixo -->
      <div v-if="queue.length > 1" class="absolute inset-x-6 -bottom-0 top-3 -z-10 rounded-3xl bg-elevated/60 ring-1 ring-default mb-32" />
    </div>

    <!-- barra de ações fixa -->
    <div v-if="slug" class="fixed bottom-6 inset-x-0 z-30 flex justify-center pointer-events-none">
      <Motion :initial="{ y: 40, opacity: 0 }" :animate="{ y: 0, opacity: 1 }" :transition="{ ...spring, delay: .2 }" class="pointer-events-auto flex items-center gap-1 rounded-2xl bg-default/90 backdrop-blur ring-1 ring-default shadow-xl p-1.5">
        <UButton color="neutral" variant="ghost" icon="i-lucide-chevron-left" :disabled="index === 0" aria-label="Anterior (←)" @click="go(-1)" />
        <UButton color="error" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" @click="act('discard')">
          Descartar <kbd class="ms-1">D</kbd>
        </UButton>
        <UButton v-if="p?.previous" color="neutral" variant="ghost" icon="i-lucide-history" :disabled="busy" @click="act('revert')">
          Manter anterior <kbd class="ms-1">V</kbd>
        </UButton>
        <UButton color="success" icon="i-lucide-check" :loading="busy" @click="act('approve')">
          Aprovar <kbd class="ms-1">A</kbd>
        </UButton>
        <UButton color="neutral" variant="ghost" trailing-icon="i-lucide-chevron-right" aria-label="Pular (→)" @click="go(1)">Pular</UButton>
      </Motion>
    </div>
  </div>
</template>
