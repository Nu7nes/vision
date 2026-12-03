<script setup lang="ts">
// Revisar um por um: cartão grande, decide pelo teclado ou arrastando (→ confirma/relevante, ← rejeita/descarta).
import { CATEGORY_LABEL } from '~~/server/lib/relevance'

const props = defineProps<{ items: any[], irrelevant?: boolean }>()
const emit = defineEmits<{ close: [], changed: [] }>()
const toast = useToast()
const { show, current: sourceOpen } = useSource()
const correct = useCorrect()
// ao salvar a correção, o item sai da fila
watch(correct.saved, (id) => { if (id && it.value?.id === id) { leaving.value = 'no'; done.value.no++; queue.value.splice(index.value, 1); emit('changed') } })

const queue = ref<any[]>([...props.items])
const total = queue.value.length
const index = ref(0)
const done = ref({ yes: 0, no: 0 })
const it = computed(() => queue.value[index.value])
const busy = ref(false)

type Leave = 'yes' | 'no' | 'next' | 'prev'
const leaving = ref<Leave>('next')
const spring = { type: 'spring', stiffness: 320, damping: 30 } as const
const variants = {
  enter: (l: Leave) => ({ opacity: 0, x: l === 'prev' ? -50 : 50, scale: .98, filter: 'blur(6px)' }),
  center: { opacity: 1, x: 0, rotate: 0, scale: 1, filter: 'blur(0px)', transition: spring },
  exit: (l: Leave) => ({
    yes: { opacity: 0, x: 380, rotate: 5, transition: { duration: .3, ease: [0.4, 0, 1, 1] } },
    no: { opacity: 0, x: -380, rotate: -5, transition: { duration: .3, ease: [0.4, 0, 1, 1] } },
    next: { opacity: 0, x: -50, filter: 'blur(6px)', transition: { duration: .16 } },
    prev: { opacity: 0, x: 50, filter: 'blur(6px)', transition: { duration: .16 } },
  }[l]),
}
const dragX = useMotionValue(0)
const yesHint = useTransform(dragX, [30, 130], [0, 1])
const noHint = useTransform(dragX, [-30, -130], [0, 1])
const tilt = useTransform(dragX, [-300, 300], [-4, 4])

const yesLabel = computed(() => props.irrelevant ? 'É relevante' : it.value?.kind === 'question' ? 'Resolvida' : it.value?.kind === 'fact' ? 'Manter' : 'Confirmar')
const noLabel = computed(() => props.irrelevant ? 'Descartar' : 'Rejeitar')

function go(d: number) {
  leaving.value = d > 0 ? 'next' : 'prev'
  index.value = Math.max(0, Math.min(queue.value.length, index.value + d))
}
async function decide(yes: boolean) {
  if (!it.value || busy.value) return
  busy.value = true
  try {
    await $fetch(`/api/items/${it.value.id}`, { method: 'PATCH', body: { status: yes ? 'confirmed' : 'rejected' } })
    leaving.value = yes ? 'yes' : 'no'
    done.value[yes ? 'yes' : 'no']++
    queue.value.splice(index.value, 1)
    emit('changed')
  } catch (e: any) {
    toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
  } finally { busy.value = false }
}
function onDragEnd(_: any, info: { offset: { x: number }, velocity: { x: number } }) {
  const x = info.offset.x + info.velocity.x * 0.15
  if (x > 150) decide(true)
  else if (x < -150) decide(false)
}
function onKey(e: KeyboardEvent) {
  if (sourceOpen.value || correct.current.value || (e.target as HTMLElement)?.closest('input, textarea, [contenteditable]') || e.ctrlKey || e.metaKey) return
  const k = e.key.toLowerCase()
  if (k === 'c' || k === 's' || k === 'enter') { e.preventDefault(); decide(true) }
  else if (k === 'r' || k === 'd' || e.key === 'Delete') decide(false)
  else if (k === 'o' && it.value) show(it.value.id)
  else if (k === 'x' && it.value) correct.open(it.value)
  else if (e.key === 'ArrowRight' || k === 'j') go(1)
  else if (e.key === 'ArrowLeft' || k === 'k') go(-1)
  else if (e.key === 'Escape') emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const KIND: Record<string, { label: string, icon: string, cls: string }> = {
  fact: { label: 'Fato', icon: 'i-lucide-badge-check', cls: 'text-success' },
  inference: { label: 'Inferência', icon: 'i-lucide-lightbulb', cls: 'text-warning' },
  question: { label: 'Pergunta em aberto', icon: 'i-lucide-circle-help', cls: 'text-info' },
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-center gap-4">
      <button type="button" class="flex items-center gap-1 text-sm text-muted hover:text-default" @click="emit('close')"><UIcon name="i-lucide-arrow-left" /> Lista</button>
      <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated">
        <div class="h-full rounded-full bg-primary transition-all duration-700 ease-[var(--ease-out-expo)]" :style="{ width: `${total ? ((done.yes + done.no) / total) * 100 : 100}%` }" />
      </div>
      <span class="text-sm tabular-nums text-muted">{{ done.yes + done.no }} / {{ total }}</span>
    </div>

    <div v-if="!it" class="rise py-16 text-center">
      <div class="pop mx-auto grid size-16 place-items-center rounded-full bg-success/10"><UIcon name="i-lucide-check-check" class="size-8 text-success" /></div>
      <h2 class="mt-5 text-2xl font-semibold text-highlighted">Fila revisada</h2>
      <p class="mt-2 text-muted">{{ done.yes }} {{ irrelevant ? 'resgatado(s)' : 'confirmado(s)' }} · {{ done.no }} {{ irrelevant ? 'descartado(s)' : 'rejeitado(s)' }}<template v-if="queue.length"> · {{ queue.length }} pulado(s)</template></p>
      <div class="mt-6 flex justify-center gap-2">
        <UButton v-if="queue.length" variant="soft" icon="i-lucide-rotate-ccw" label="Voltar aos pulados" @click="index = 0" />
        <UButton color="neutral" variant="ghost" label="Voltar à lista" @click="emit('close')" />
      </div>
    </div>

    <div v-else class="relative">
      <AnimatePresence mode="wait" :custom="leaving">
        <Motion :key="it.id" :custom="leaving" :variants="variants" initial="enter" animate="center" exit="exit"
          drag="x" :drag-snap-to-origin="true" :drag-elastic="0.6" :style="{ x: dragX, rotate: tilt }" @drag-end="onDragEnd"
          class="relative cursor-grab touch-pan-y select-none rounded-3xl bg-default p-7 shadow-[0_12px_40px_-12px_rgb(0_0_0/.14)] ring-1 ring-default active:cursor-grabbing sm:p-10">
          <Motion :style="{ opacity: yesHint }" class="pointer-events-none absolute inset-0 rounded-3xl bg-success/5 ring-2 ring-success/60" />
          <Motion :style="{ opacity: noHint }" class="pointer-events-none absolute inset-0 rounded-3xl bg-error/5 ring-2 ring-error/60" />
          <Motion :style="{ opacity: yesHint }" class="pointer-events-none absolute right-6 top-6 rotate-6 rounded-xl bg-success px-3 py-1 text-sm font-semibold text-inverted">{{ yesLabel }}</Motion>
          <Motion :style="{ opacity: noHint }" class="pointer-events-none absolute left-6 top-6 -rotate-6 rounded-xl bg-error px-3 py-1 text-sm font-semibold text-inverted">{{ noLabel }}</Motion>

          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span class="flex items-center gap-1.5" :class="KIND[it.kind]?.cls"><UIcon :name="KIND[it.kind]?.icon ?? 'i-lucide-dot'" class="size-4" />{{ KIND[it.kind]?.label }}</span>
            <span v-if="it.category" class="rounded-full bg-elevated px-2.5 py-0.5">{{ CATEGORY_LABEL[it.category as keyof typeof CATEGORY_LABEL] ?? it.category }}</span>
            <span v-if="it.kind === 'inference' && it.confidence != null" class="rounded-full bg-elevated px-2.5 py-0.5 tabular-nums">{{ Math.round(it.confidence * 100) }}% confiança</span>
          </div>
          <p class="mt-4 text-2xl font-medium leading-snug tracking-tight text-highlighted">{{ it.statement }}</p>
          <p v-if="it.reasoning && it.kind !== 'fact'" class="mt-4 text-sm text-muted"><span class="text-warning">Por quê:</span> {{ it.reasoning }}</p>
          <div v-if="it.quote" class="mt-5 rounded-2xl bg-elevated/50 px-4 py-3 text-sm text-muted">"{{ it.quote }}"</div>
          <button type="button" class="mt-4 inline-flex items-center gap-1.5 text-sm text-primary hover:underline underline-offset-2" @pointerdown.stop @click="show(it.id)">
            <UIcon name="i-lucide-message-square-quote" class="size-4" /> ver onde foi dito <kbd>O</kbd>
          </button>
          <p v-if="it.extraction_title" class="mt-6 truncate text-xs text-dimmed">{{ it.extraction_title }}</p>
        </Motion>
      </AnimatePresence>
      <div v-if="queue.length > 1" class="absolute inset-x-6 -bottom-2 top-3 -z-10 rounded-3xl bg-elevated/60 ring-1 ring-default" />
    </div>

    <div v-if="it" class="flex justify-center pt-4">
      <Motion :initial="{ y: 30, opacity: 0 }" :animate="{ y: 0, opacity: 1 }" :transition="{ ...spring, delay: .15 }"
        class="flex items-center gap-1 rounded-2xl bg-default/90 p-1.5 shadow-xl ring-1 ring-default backdrop-blur">
        <UButton color="neutral" variant="ghost" icon="i-lucide-chevron-left" :disabled="index === 0" aria-label="Anterior" @click="go(-1)" />
        <UButton color="error" variant="ghost" :icon="irrelevant ? 'i-lucide-trash-2' : 'i-lucide-x'" :disabled="busy" @click="decide(false)">
          {{ noLabel }} <kbd class="ms-1">{{ irrelevant ? 'D' : 'R' }}</kbd>
        </UButton>
        <UButton v-if="!irrelevant" color="neutral" variant="ghost" icon="i-lucide-pencil-line" @click="correct.open(it)">Corrigir <kbd class="ms-1">X</kbd></UButton>
        <UButton color="success" :icon="irrelevant ? 'i-lucide-star' : 'i-lucide-check'" :loading="busy" @click="decide(true)">
          {{ yesLabel }} <kbd class="ms-1">{{ irrelevant ? 'S' : 'C' }}</kbd>
        </UButton>
        <UButton color="neutral" variant="ghost" trailing-icon="i-lucide-chevron-right" @click="go(1)">Pular</UButton>
      </Motion>
    </div>
    <p v-if="it" class="text-center text-xs text-dimmed">arraste o cartão → {{ yesLabel.toLowerCase() }}, ← {{ noLabel.toLowerCase() }} · Esc volta à lista</p>
  </div>
</template>
