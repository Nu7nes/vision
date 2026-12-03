<script setup lang="ts">
// Texto extraído de um anexo. Para áudio: player, versões de transcrição (comparar) e retranscrever com outro modelo.
const props = defineProps<{ captureId: string, attachment: string, text: string, versions?: { file: string, model: string, at: string | null, text: string }[], segments?: any, busy?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const toast = useToast()
const isAudio = computed(() => /\.(mp3|m4a|wav|ogg|oga|opus|webm|aac|flac|mp4|m4v|mov|amr|3gp)$/i.test(props.attachment))
const name = computed(() => props.attachment.split('/').pop())
const modelOf = (t: string) => t.split('\n', 1)[0].match(/modelo ([\w.-]+)/)?.[1] ?? 'modelo anterior'

const tabs = computed(() => [
  { label: `Atual · ${modelOf(props.text)}`, value: 'current', text: props.text },
  ...(props.versions ?? []).map(v => ({ label: `${v.model}${v.at ? ` · ${new Date(v.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}`, value: v.file, text: v.text })),
])
const tab = ref('current')
const shown = computed(() => tabs.value.find(t => t.value === tab.value)?.text ?? props.text)
const compare = ref(false)

// ---- retranscrever ----
const open = ref(false)
const { data: models } = useFetch<any[]>('/api/ai/transcribe-models', { lazy: true, server: false })
const model = ref('gpt-transcribe')
const estimate = ref<{ seconds: number, transcribe: number, extract: number, total: number } | null>(null)
const usd = (n: number) => n < 0.01 ? `US$${n.toFixed(4)}` : `US$${n.toFixed(2)}`
const modelItems = computed(() => (models.value ?? []).map(m => ({ label: `${m.label} · US$${m.perMinute}/min${m.deprecated ? ' · descontinuado' : ''}`, value: m.id })))
const selected = computed(() => models.value?.find(m => m.id === model.value))

watch([open, model], async () => {
  if (!open.value) return
  estimate.value = null
  estimate.value = await $fetch<any>(`/api/entries/${props.captureId}/retranscribe`, { method: 'POST', body: { attachment: props.attachment, model: model.value, dryRun: true } })
})

async function run() {
  try {
    await $fetch(`/api/entries/${props.captureId}/retranscribe`, { method: 'POST', body: { attachment: props.attachment, model: model.value } })
    open.value = false
    tab.value = 'current'
    toast.add({ title: 'Retranscrevendo', description: `${name.value} com ${model.value}. A versão anterior foi guardada para comparação.`, icon: 'i-lucide-audio-lines', color: 'primary' })
  } catch (e: any) {
    toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
  }
}
</script>

<template>
  <div class="rounded-lg ring ring-default p-3 space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <UIcon :name="isAudio ? 'i-lucide-audio-lines' : 'i-lucide-file-text'" class="size-4 text-primary" />
      <span class="text-sm font-medium truncate">{{ isAudio ? 'Transcrição de' : 'Texto extraído de' }} {{ name }}</span>
      <div v-if="isAudio" class="ms-auto flex gap-2">
        <UButton v-if="versions?.length" size="xs" color="neutral" variant="ghost" icon="i-lucide-columns-2" :label="compare ? 'Uma por vez' : 'Comparar lado a lado'" @click="compare = !compare" />
        <UButton size="xs" variant="soft" icon="i-lucide-refresh-cw" label="Retranscrever" :disabled="busy" @click="open = true" />
      </div>
    </div>
    <audio v-if="isAudio" :src="`/api/files/${attachment}`" controls preload="metadata" class="w-full h-10" />

    <template v-if="compare && versions?.length">
      <div class="grid gap-3 md:grid-cols-2">
        <div v-for="t in tabs.slice(0, 2)" :key="t.value">
          <p class="text-xs text-muted mb-1">{{ t.label }}</p>
          <div class="whitespace-pre-wrap text-sm bg-elevated rounded-lg p-3 max-h-[32rem] overflow-auto">{{ t.text }}</div>
        </div>
      </div>
    </template>
    <template v-else>
      <UTabs v-if="tabs.length > 1" v-model="tab" :items="tabs" :content="false" size="xs" />
      <TranscriptDoc v-if="segments && tab === 'current'" :capture-id="captureId" :attachment="attachment" :segments="segments"
        :busy="busy" @retranscribe="open = true" @changed="emit('changed')" />
      <UCollapsible v-else :default-open="false">
        <UButton color="neutral" variant="link" size="xs" trailing-icon="i-lucide-chevron-down" :label="`Ver texto (${shown.length.toLocaleString('pt-BR')} caracteres)`" />
        <template #content>
          <div class="mt-2 whitespace-pre-wrap text-sm bg-elevated rounded-lg p-3 max-h-[32rem] overflow-auto">{{ shown }}</div>
        </template>
      </UCollapsible>
    </template>

    <UModal v-model:open="open" title="Retranscrever áudio">
      <template #body>
        <div class="space-y-3">
          <UFormField label="Modelo">
            <USelect v-model="model" :items="modelItems" class="w-full" />
          </UFormField>
          <p v-if="selected" class="text-sm text-muted">{{ selected.note }}</p>
          <UAlert v-if="selected?.deprecated" color="warning" variant="subtle" icon="i-lucide-calendar-x"
            :description="`A OpenAI anunciou o desligamento deste modelo em ${new Date(selected.deprecated).toLocaleDateString('pt-BR')}.`" />
          <div v-if="estimate" class="text-sm divide-y divide-default">
            <div class="flex py-1.5"><span class="flex-1">Transcrição · {{ Math.round(estimate.seconds / 60) }} min</span>{{ usd(estimate.transcribe) }}</div>
            <div class="flex py-1.5"><span class="flex-1">Nova extração (aprox.)</span>{{ usd(estimate.extract) }}</div>
            <div class="flex py-1.5 font-semibold"><span class="flex-1">Total estimado</span>~{{ usd(estimate.total) }}</div>
          </div>
          <USkeleton v-else class="h-20" />
          <p class="text-xs text-dimmed">A transcrição atual fica guardada como versão para comparar. A extração é refeita com o novo texto.</p>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="open = false" />
          <UButton icon="i-lucide-audio-lines" label="Retranscrever" :disabled="!estimate" @click="run" />
        </div>
      </template>
    </UModal>
  </div>
</template>
