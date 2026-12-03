<script setup lang="ts">
// Transcrição como documento (estilo wiki): um bloco por trecho de ~30s.
// Margem com tempo + play do trecho; suspeitos destacados; clique no texto para corrigir no lugar.
interface Seg { start: number, end: number, text: string, suspect?: { code: string, detail: string }[], corrected?: string, correctedAt?: string }
interface Policy { mode: 'none' | 'review' | 'retranscribe', suspectRatio: number, pending: number, total: number }
const props = defineProps<{ captureId: string, attachment: string, segments: { list: Seg[], policy: Policy }, busy?: boolean }>()
const emit = defineEmits<{ retranscribe: [], changed: [] }>()
const toast = useToast()

const list = ref<Seg[]>(props.segments.list)
const policy = ref<Policy>(props.segments.policy)
watch(() => props.segments, (s) => { list.value = s.list; policy.value = s.policy })

const onlySuspect = ref(false)
const shown = computed(() => list.value.map((s, i) => ({ s, i })).filter(({ s }) => !onlySuspect.value || s.suspect?.length || s.corrected != null))
const correctedCount = computed(() => list.value.filter(s => s.corrected != null).length)
const suspectCount = computed(() => list.value.filter(s => s.suspect?.length).length)
const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const reasonLabel: Record<string, string> = { 'idioma': 'outro idioma', 'repeticao': 'repetição', 'pouco-texto': 'pouco texto', 'nome': 'nome' }

// ---- player de trechos ----
const audio = ref<HTMLAudioElement>()
const playing = ref<number | null>(null)
function play(i: number) {
  const a = audio.value
  if (!a) return
  if (playing.value === i && !a.paused) { a.pause(); playing.value = null; return }
  playing.value = i
  a.currentTime = list.value[i].start
  a.play()
}
function onTime() {
  const a = audio.value
  if (a && playing.value != null && a.currentTime >= list.value[playing.value].end) { a.pause(); playing.value = null }
}

// ---- edição no lugar ----
const editing = ref<number | null>(null)
const draft = ref('')
const saving = ref(false)
function edit(i: number) {
  if (props.busy) return
  editing.value = i
  draft.value = list.value[i].corrected ?? list.value[i].text
  nextTick(() => (document.querySelector(`#seg-${i} textarea`) as HTMLTextAreaElement | null)?.focus())
}
async function save(i: number, text: string | null) {
  saving.value = true
  try {
    const r = await $fetch<any>(`/api/entries/${props.captureId}/segments`, { method: 'PATCH', body: { attachment: props.attachment, index: i, text } })
    list.value = r.list
    policy.value = r.policy
    editing.value = null
    emit('changed')
  } catch (e: any) {
    toast.add({ title: 'Não foi possível salvar', description: e.data?.message || e.message, color: 'error' })
  } finally { saving.value = false }
}
function keydown(ev: KeyboardEvent, i: number) {
  if (ev.key === 'Escape') editing.value = null
  if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) save(i, draft.value)
}
// ouvir o trecho enquanto edita
watch(editing, (i) => { if (i != null && list.value[i].suspect?.length) play(i) })

const reprocessing = ref(false)
async function reprocess() {
  reprocessing.value = true
  try { await $fetch(`/api/entries/${props.captureId}/extract`, { method: 'POST' }) }
  catch (e: any) { toast.add({ title: 'Falha ao enfileirar', description: e.data?.message || e.message, color: 'error' }) }
  finally { reprocessing.value = false }
}
</script>

<template>
  <div class="space-y-3">
    <audio ref="audio" :src="`/api/files/${attachment}`" preload="metadata" class="hidden" @timeupdate="onTime" @pause="playing = null" />

    <!-- o que a regra recomenda -->
    <UAlert v-if="policy.mode === 'retranscribe'" color="warning" variant="subtle" icon="i-lucide-triangle-alert"
      :title="`${Math.round(policy.suspectRatio * 100)}% do áudio parece ter problemas`"
      description="Acima de 30% em um áudio longo, corrigir à mão não compensa. Tente retranscrever com outro modelo."
      :actions="[{ label: 'Retranscrever', icon: 'i-lucide-refresh-cw', onClick: () => emit('retranscribe') }]" />
    <UAlert v-else-if="policy.mode === 'review'" color="info" variant="subtle" icon="i-lucide-ear"
      :title="`${policy.pending} trecho(s) para conferir · ${Math.round(policy.suspectRatio * 100)}% do áudio`"
      description="Ouça o trecho destacado e corrija clicando no texto. O que você corrigir vira fonte confirmada." />

    <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>{{ list.length }} trechos · {{ suspectCount }} suspeitos · {{ correctedCount }} revisados por você</span>
      <USwitch v-if="suspectCount || correctedCount" v-model="onlySuspect" size="xs" label="só suspeitos e revisados" class="ms-auto" />
      <UButton v-if="correctedCount" size="xs" variant="soft" icon="i-lucide-sparkles" label="Reprocessar com as correções"
        :loading="reprocessing || busy" @click="reprocess" />
    </div>

    <!-- documento -->
    <div class="rounded-lg bg-default">
      <div v-for="{ s, i } in shown" :id="`seg-${i}`" :key="i"
        class="group relative flex gap-3 py-1.5 px-2 rounded-lg transition-colors"
        :class="[
          playing === i ? 'bg-primary/10' :
          s.corrected != null ? 'bg-success/5' :
          s.suspect?.length ? 'bg-warning/10' : 'hover:bg-elevated/50',
        ]">
        <!-- margem -->
        <div class="w-20 shrink-0 flex items-start justify-end gap-1 pt-0.5">
          <UButton size="xs" color="neutral" variant="ghost" :aria-label="`Ouvir trecho ${mmss(s.start)}`"
            :icon="playing === i ? 'i-lucide-pause' : 'i-lucide-play'"
            :class="playing === i || s.suspect?.length ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'" @click="play(i)" />
          <span class="text-xs font-mono text-dimmed pt-1">{{ mmss(s.start) }}</span>
        </div>

        <!-- conteúdo -->
        <div class="flex-1 min-w-0">
          <template v-if="editing === i">
            <UTextarea v-model="draft" autoresize :rows="2" class="w-full" @keydown="keydown($event, i)" />
            <div class="mt-1.5 flex flex-wrap items-center gap-2">
              <UButton size="xs" icon="i-lucide-check" label="Confirmar" :loading="saving" @click="save(i, draft)" />
              <UButton size="xs" color="neutral" variant="ghost" label="Cancelar" @click="editing = null" />
              <UButton v-if="s.corrected != null" size="xs" color="neutral" variant="ghost" icon="i-lucide-undo-2" label="Voltar ao original" @click="save(i, null)" />
              <span class="text-xs text-dimmed ms-auto">Ctrl+Enter confirma · Esc cancela</span>
            </div>
            <p v-if="s.corrected != null" class="mt-1 text-xs text-dimmed">Original: {{ s.text }}</p>
          </template>
          <template v-else>
            <p class="text-sm leading-relaxed cursor-text rounded px-1 -mx-1 hover:bg-elevated" :class="{ 'text-dimmed italic': !(s.corrected ?? s.text) }"
              title="Clique para corrigir" @click="edit(i)">
              {{ (s.corrected ?? s.text) || '(sem fala)' }}
            </p>
            <div v-if="s.corrected != null || s.suspect?.length" class="mt-1 flex flex-wrap gap-1">
              <UBadge v-if="s.corrected != null" color="success" variant="subtle" size="sm" icon="i-lucide-user-check" label="revisado por você" />
              <template v-else>
                <UTooltip v-for="r in s.suspect" :key="r.code + r.detail" :text="r.detail">
                  <UBadge color="warning" variant="subtle" size="sm" icon="i-lucide-circle-help" :label="reasonLabel[r.code] ?? r.code" />
                </UTooltip>
              </template>
            </div>
          </template>
        </div>
      </div>
      <p v-if="!shown.length" class="text-sm text-muted p-3">Nenhum trecho suspeito.</p>
    </div>
  </div>
</template>
