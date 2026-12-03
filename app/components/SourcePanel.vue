<script setup lang="ts">
// Painel lateral com a origem de um item: o fato, a mensagem/trecho original destacado no meio da conversa
// e, se veio de áudio, o trecho para ouvir. Abre por cima de qualquer tela.
import { CATEGORY_LABEL } from '~~/server/lib/relevance'

const { current, close } = useSource()
const open = computed({ get: () => !!current.value, set: (v) => { if (!v) close() } })
const data = ref<any>(null)
const loading = ref(false)
const failed = ref<string | null>(null)

watch(current, async (id) => {
  if (!id) return
  loading.value = true
  failed.value = null
  try { data.value = await $fetch(`/api/items/${id}/source`) } catch (e: any) { failed.value = e.data?.message || e.message; data.value = null } finally { loading.value = false }
})

const KIND: Record<string, { label: string, dot: string }> = {
  fact: { label: 'Fato', dot: 'bg-success' }, inference: { label: 'Inferência', dot: 'bg-warning' }, question: { label: 'Pergunta em aberto', dot: 'bg-info' },
}
// "[10:02] Robson Silva (Nalin): texto" → partes (para mostrar como conversa)
const parse = (l: string) => {
  const m = l.match(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*([^:]{1,80}):\s?(.*)$/)
  return m ? { time: m[1], who: m[2], text: m[3] } : { time: '', who: '', text: l }
}
// destaca a citação dentro da mensagem (busca sem diferenciar maiúsculas)
function marks(text: string) {
  const q = (data.value?.item?.quote ?? '').trim()
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1
  if (i < 0) return [{ t: text, hit: false }]
  return [{ t: text.slice(0, i), hit: false }, { t: text.slice(i, i + q.length), hit: true }, { t: text.slice(i + q.length), hit: false }]
}
// trechos longos (áudio): mostra só o fim do anterior e o começo do seguinte
const clip = (s: string, side: 'end' | 'start') => s.length <= 220 ? s : side === 'end' ? '…' + s.slice(-200) : s.slice(0, 200) + '…'
const fmt = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })

// ouvir o trecho do áudio
const audio = ref<HTMLAudioElement>()
const playing = ref(false)
function play() {
  const a = audio.value
  if (!a || !data.value?.audio) return
  if (playing.value) { a.pause(); return }
  a.currentTime = data.value.audio.start
  a.play()
}
function onTime() { const a = audio.value; if (a && data.value?.audio && a.currentTime >= data.value.audio.end) a.pause() }
</script>

<template>
  <USlideover v-model:open="open" side="right" :ui="{ content: 'max-w-lg' }" title="Fonte" :description="data?.capture?.title">
    <template #body>
      <div v-if="loading" class="space-y-3">
        <div v-for="i in 5" :key="i" class="ghost h-3 rounded-full bg-elevated" :style="{ width: `${90 - i * 9}%`, '--i': i }" />
      </div>
      <p v-else-if="failed" class="text-sm text-error">{{ failed }}</p>

      <div v-else-if="data" class="space-y-6">
        <!-- o item -->
        <div class="rise">
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span class="flex items-center gap-1.5"><span class="size-1.5 rounded-full" :class="KIND[data.item.kind]?.dot" />{{ KIND[data.item.kind]?.label }}</span>
            <span v-if="data.item.category" class="rounded-full ring-1 ring-default px-2 py-0.5">{{ CATEGORY_LABEL[data.item.category as keyof typeof CATEGORY_LABEL] ?? data.item.category }}</span>
            <span v-if="data.item.status === 'confirmed'" class="text-success flex items-center gap-1"><UIcon name="i-lucide-check" /> confirmado por você</span>
          </div>
          <p class="mt-2 text-[15px] leading-7 text-highlighted">{{ data.item.statement }}</p>
          <p v-if="data.item.kind === 'inference' && data.item.reasoning" class="mt-2 text-sm text-muted">
            <span class="text-warning">Por que é inferência{{ data.item.confidence != null ? ` (${Math.round(data.item.confidence * 100)}%)` : '' }}:</span> {{ data.item.reasoning }}
          </p>
        </div>

        <!-- de onde veio: a mensagem original no meio da conversa -->
        <div v-if="data.context" class="rise" style="--i: 2">
          <div class="flex items-center gap-2 mb-2">
            <p class="text-xs font-medium uppercase tracking-wider text-dimmed">Onde foi dito</p>
            <span v-if="data.where" class="text-xs text-dimmed truncate">· {{ data.where }}</span>
            <UButton v-if="data.audio" size="xs" variant="soft" class="ms-auto" :icon="playing ? 'i-lucide-pause' : 'i-lucide-play'" :label="playing ? 'Pausar' : 'Ouvir trecho'" @click="play" />
            <audio v-if="data.audio" ref="audio" :src="data.audio.src" preload="metadata" class="hidden" @timeupdate="onTime" @play="playing = true" @pause="playing = false" />
          </div>
          <div class="rounded-xl bg-elevated/40 p-3 space-y-2 text-sm">
            <div v-for="(l, i) in data.context.before.slice(-2)" :key="'b' + i" class="opacity-50">
              <template v-if="parse(l).who"><span class="text-xs text-dimmed font-mono">{{ parse(l).time }}</span> <span class="font-medium">{{ parse(l).who }}</span></template>
              <p>{{ clip(parse(l).text, 'end') }}</p>
            </div>
            <div v-for="(l, i) in data.context.match" :key="'m' + i" class="pop rounded-xl bg-default ring-1 ring-primary/30 shadow-sm px-3 py-2" :style="{ '--i': 3 + i }">
              <template v-if="parse(l).who"><span class="text-xs text-dimmed font-mono">{{ parse(l).time }}</span> <span class="font-medium text-highlighted">{{ parse(l).who }}</span></template>
              <p class="text-default"><template v-for="(m, k) in marks(parse(l).text)" :key="k"><mark v-if="m.hit" class="rounded bg-primary/25 px-0.5 text-highlighted">{{ m.t }}</mark><template v-else>{{ m.t }}</template></template></p>
            </div>
            <div v-for="(l, i) in data.context.after.slice(0, 2)" :key="'a' + i" class="opacity-50">
              <template v-if="parse(l).who"><span class="text-xs text-dimmed font-mono">{{ parse(l).time }}</span> <span class="font-medium">{{ parse(l).who }}</span></template>
              <p>{{ clip(parse(l).text, 'start') }}</p>
            </div>
          </div>
        </div>
        <div v-else-if="data.item.quote" class="rise" style="--i: 2">
          <p class="text-xs font-medium uppercase tracking-wider text-dimmed mb-2">Trecho</p>
          <blockquote class="rounded-xl bg-elevated/50 px-3 py-2 text-sm text-muted">"{{ data.item.quote }}"</blockquote>
        </div>
        <p v-else class="text-sm text-muted rise" style="--i: 2">Sem trecho literal: {{ data.item.kind === 'fact' ? 'fato' : 'item' }} tirado do material como um todo (ou de uma imagem).</p>

        <!-- captura -->
        <div class="rise flex items-center gap-3 rounded-xl ring-1 ring-default p-3" style="--i: 4">
          <UIcon :name="sourceMeta[data.capture.source]?.icon ?? 'i-lucide-file-text'" class="size-5 text-muted shrink-0" />
          <div class="flex-1 min-w-0">
            <p class="text-sm truncate">{{ data.capture.title }}</p>
            <p v-if="data.capture.created_at" class="text-xs text-dimmed">{{ fmt(data.capture.created_at) }}</p>
          </div>
          <span v-if="String(data.item.id).startsWith('corr-')" class="text-xs text-primary">correção sua</span>
          <UButton v-else :to="`/e/${data.capture.id}`" size="xs" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-up-right" label="Abrir" @click="close" />
        </div>
      </div>
    </template>
  </USlideover>
</template>
