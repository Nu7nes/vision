<script setup lang="ts">
const toast = useToast()
const text = ref('')
const title = ref('')
const source = ref('manual')
const tags = ref<string[]>([])
const files = ref<File[]>([])
const saving = ref(false)

const sources = Object.entries(sourceMeta).map(([value, m]) => ({ value, label: m.label, icon: m.icon }))
const { data: recent, refresh } = await useFetch<any[]>('/api/entries', { query: { limit: 30 } })
onAppEvent(['capture.created', 'job.done', 'import.done'], debounce(() => refresh(), 400))

function addFiles(list: FileList | File[] | null | undefined) {
  if (list) files.value = [...files.value, ...Array.from(list)]
}
function onPaste(ev: ClipboardEvent) {
  const pasted = Array.from(ev.clipboardData?.files ?? [])
  if (pasted.length) { ev.preventDefault(); addFiles(pasted) }
}

// ---------- estimativa de custo (aproximada) ----------
interface Estimate { lines: { stage: string, model: string, detail: string, cost: number }[], total: number, remaining: number | null, budget: number }
const estimate = ref<Estimate | null>(null)
const isZip = (f: File) => /\.zip$/i.test(f.name)
// áudio ou vídeo (o WhatsApp exporta gravações como .mp4): ambos são transcritos
const isAudioFile = (f: File) => f.type.startsWith('audio/') || f.type.startsWith('video/')
  || /\.(mp3|m4a|wav|ogg|oga|opus|webm|aac|flac|amr|3gp|mp4|m4v|mov)$/i.test(f.name)
const durations = new WeakMap<File, number>()

function audioDuration(f: File): Promise<number> {
  if (durations.has(f)) return Promise.resolve(durations.get(f)!)
  return new Promise((resolve) => {
    const a = new Audio()
    const url = URL.createObjectURL(f)
    const done = (s: number) => { URL.revokeObjectURL(url); durations.set(f, s); resolve(s) }
    a.preload = 'metadata'
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : f.size / 16000) // fallback ~128kbps
    a.onerror = () => done(f.size / 16000)
    a.src = url
  })
}

async function computeEstimate() {
  const nonZip = files.value.filter(f => !isZip(f))
  if (!text.value.trim() && !nonZip.length) { estimate.value = null; return }
  let chars = text.value.length
  let images = 0
  const audio: { name: string, seconds: number }[] = []
  for (const f of nonZip) {
    if (f.type.startsWith('image/')) images++
    else if (isAudioFile(f)) audio.push({ name: f.name, seconds: await audioDuration(f) })
    else if (/\.pdf$/i.test(f.name)) chars += Math.min(f.size * 0.15, 120_000)   // aproximação: PDF digital
    else if (/\.(xlsx|xlsm)$/i.test(f.name)) chars += Math.min(f.size, 60_000)
    else chars += Math.min(f.size, 60_000)
  }
  estimate.value = await $fetch<Estimate>('/api/ai/estimate', { method: 'POST', body: { chars, images, audio } })
}
watch([files, () => text.value.length > 0], debounce(computeEstimate, 400), { deep: true })
const usd = (n: number) => n < 0.01 ? `US$${n.toFixed(4)}` : `US$${n.toFixed(2)}`

// ---------- confirmação ----------
const confirm = ref<{ kind: 'attach' } | { kind: 'import', ids: string[], count: number, estimateUsd: number, note?: string } | null>(null)

async function importZips(zips: File[]) {
  const fd = new FormData()
  zips.forEach(z => fd.append('files', z, z.name))
  const res = await $fetch<any[]>('/api/import/whatsapp', { method: 'POST', body: fd })
  const ids = res.flatMap(r => r.captures)
  for (const r of res) {
    if (r.skippedFiles.length) toast.add({ title: 'Anexos omitidos por segurança', description: r.skippedFiles.join(', '), color: 'warning', icon: 'i-lucide-shield-alert' })
  }
  if (!ids.length) { toast.add({ title: 'Nada novo', description: 'Todas as mensagens já tinham sido importadas.', icon: 'i-lucide-info' }); return }
  const p = await $fetch<any>('/api/ai/pending', { query: { ids: ids.join(',') } })
  confirm.value = { kind: 'import', ids, count: p.count, estimateUsd: p.estimateUsd, note: p.note }
}

async function processImported() {
  if (confirm.value?.kind !== 'import') return
  await $fetch('/api/ai/pending', { method: 'POST', body: { ids: confirm.value.ids } })
  confirm.value = null
}

function requestSave() {
  if (!text.value.trim() && !files.value.length) return
  const hasAttachments = files.value.some(f => !isZip(f))
  if (hasAttachments && estimate.value?.total) confirm.value = { kind: 'attach' }
  else save(true)
}

async function save(extract: boolean) {
  confirm.value = null
  saving.value = true
  try {
    const zips = files.value.filter(isZip)
    if (zips.length) {
      files.value = files.value.filter(f => !isZip(f))
      await importZips(zips)
      if (!text.value.trim() && !files.value.length) return
    }
    const fd = new FormData()
    fd.append('text', text.value)
    fd.append('title', title.value)
    fd.append('source', source.value)
    fd.append('tags', tags.value.join(','))
    fd.append('extract', String(extract))
    files.value.forEach(f => fd.append('files', f, f.name || 'colado.png'))
    await $fetch('/api/entries', { method: 'POST', body: fd })
    text.value = ''; title.value = ''; tags.value = []; files.value = []
    toast.add({ title: extract ? 'Salvo — processando com IA' : 'Salvo (sem processar)', icon: 'i-lucide-check', color: 'success',
      description: extract ? 'Acompanhe pelo ícone de atividade no topo.' : undefined })
  } catch (e: any) {
    toast.add({ title: 'Erro ao salvar', description: e.data?.message || e.message, color: 'error' })
  } finally {
    saving.value = false
  }
}

// ---------- interface ----------
const dragging = ref(0)
const details = ref(false)
const fileInput = ref<HTMLInputElement>()
const kb = (n: number) => n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`
function fileMeta(f: File) {
  if (isZip(f)) return { icon: 'i-lucide-message-circle', bg: 'bg-success/15', fg: 'text-success', note: 'importar WhatsApp' }
  if (isAudioFile(f)) {
    const s = durations.get(f)
    return { icon: 'i-lucide-audio-lines', bg: 'bg-primary/15', fg: 'text-primary', note: s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : kb(f.size) }
  }
  if (f.type.startsWith('image/')) return { icon: 'i-lucide-image', bg: 'bg-info/15', fg: 'text-info', note: kb(f.size) }
  if (/\.pdf$/i.test(f.name)) return { icon: 'i-lucide-file-text', bg: 'bg-error/10', fg: 'text-error', note: kb(f.size) }
  if (/\.(xlsx|xlsm|csv)$/i.test(f.name)) return { icon: 'i-lucide-sheet', bg: 'bg-success/15', fg: 'text-success', note: kb(f.size) }
  return { icon: 'i-lucide-paperclip', bg: 'bg-elevated', fg: 'text-muted', note: kb(f.size) }
}
const byDay = computed(() => {
  const out: { day: string, list: any[] }[] = []
  const today = new Date().toDateString()
  const yesterday = new Date(Date.now() - 864e5).toDateString()
  for (const e of recent.value ?? []) {
    const d = new Date(e.created_at ?? e.created)
    const day = d.toDateString() === today ? 'Hoje' : d.toDateString() === yesterday ? 'Ontem' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
    const last = out.at(-1)
    if (last?.day === day) last.list.push(e)
    else out.push({ day, list: [e] })
  }
  return out
})
</script>

<template>
  <div class="space-y-10">
    <div class="rise">
      <h1 class="text-3xl font-semibold tracking-tight text-highlighted">Capturar</h1>
      <p class="mt-1 text-muted">Tudo que entra aqui vira conhecimento: conversas, áudios, prints, planilhas, PDFs, exports do WhatsApp.</p>
    </div>

    <!-- compositor -->
    <div class="rise relative" style="--i: 1"
      @dragenter.prevent="dragging++" @dragleave.prevent="dragging--" @dragover.prevent @drop.prevent="dragging = 0; addFiles($event.dataTransfer?.files)">
      <div class="rounded-3xl bg-default ring-1 ring-default shadow-[0_1px_0_rgb(0_0_0/.03),0_12px_40px_-16px_rgb(0_0_0/.12)] transition-all duration-300 focus-within:ring-2 focus-within:ring-primary/50"
        :class="{ 'scale-[1.01] ring-2 ring-primary/60': dragging }">
        <UTextarea v-model="text" :rows="6" autoresize :maxrows="20" autofocus class="w-full" variant="none" size="xl"
          :ui="{ base: 'px-6 pt-5 text-[15px] leading-7' }"
          placeholder="Cole aqui qualquer coisa: conversa do WhatsApp, anotação de reunião, regra, bug resolvido…"
          @paste="onPaste" @keydown.ctrl.enter="requestSave" @keydown.meta.enter="requestSave" />

        <!-- anexos -->
        <div class="flex flex-wrap gap-2 px-5 empty:hidden">
          <AnimatePresence>
            <Motion v-for="(f, i) in files" :key="f.name + f.size + i" layout :initial="{ opacity: 0, scale: .8, y: 6 }" :animate="{ opacity: 1, scale: 1, y: 0 }" :exit="{ opacity: 0, scale: .8 }"
              :transition="{ type: 'spring', stiffness: 420, damping: 30 }"
              class="group flex items-center gap-2.5 rounded-2xl bg-elevated/60 py-1.5 pe-1.5 ps-2.5 text-sm">
              <span class="grid size-7 place-items-center rounded-lg" :class="fileMeta(f).bg"><UIcon :name="fileMeta(f).icon" class="size-4" :class="fileMeta(f).fg" /></span>
              <span class="max-w-56 truncate">{{ f.name || 'imagem colada' }}</span>
              <span class="text-xs text-dimmed tabular-nums">{{ fileMeta(f).note }}</span>
              <button type="button" class="grid size-6 place-items-center rounded-md text-dimmed hover:bg-default hover:text-error transition-colors" aria-label="Remover" @click="files.splice(i, 1)">
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
            </Motion>
          </AnimatePresence>
        </div>

        <!-- detalhes (recolhido) -->
        <AnimatePresence>
          <Motion v-if="details" :initial="{ height: 0, opacity: 0 }" :animate="{ height: 'auto', opacity: 1 }" :exit="{ height: 0, opacity: 0 }" :transition="{ duration: .3, ease: [0.16, 1, 0.3, 1] }" class="overflow-hidden">
            <div class="flex flex-col gap-2 px-5 pt-3 sm:flex-row">
              <UInput v-model="title" placeholder="Título (opcional)" icon="i-lucide-heading" variant="soft" class="sm:flex-1" />
              <USelect v-model="source" :items="sources" variant="soft" class="sm:w-40" :icon="sourceMeta[source]?.icon" />
              <UInputTags v-model="tags" placeholder="tags…" variant="soft" class="sm:flex-1" />
            </div>
          </Motion>
        </AnimatePresence>

        <!-- barra -->
        <div class="flex flex-wrap items-center gap-1.5 px-3 pb-3 pt-3">
          <UButton color="neutral" variant="ghost" icon="i-lucide-paperclip" label="Anexar" @click="fileInput?.click()" />
          <input ref="fileInput" type="file" multiple hidden @change="addFiles(($event.target as HTMLInputElement).files)">
          <UButton color="neutral" variant="ghost" :icon="details ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'" :label="details ? 'Menos' : 'Título, origem, tags'" @click="details = !details" />
          <span class="ms-auto" />
          <Transition enter-from-class="opacity-0 translate-x-2" leave-to-class="opacity-0" enter-active-class="transition duration-300" leave-active-class="transition duration-150">
            <UTooltip v-if="estimate" :text="estimate.lines.map(l => `${l.detail}: ${usd(l.cost)}`).join(' · ')">
              <span class="flex items-center gap-1.5 rounded-full bg-elevated px-3 py-1 text-xs text-muted tabular-nums"><UIcon name="i-lucide-coins" class="size-3.5" />IA ~{{ usd(estimate.total) }}</span>
            </UTooltip>
          </Transition>
          <UButton :loading="saving" :disabled="!text.trim() && !files.length" icon="i-lucide-arrow-up" class="rounded-xl" @click="requestSave">
            Salvar <kbd class="ms-1">Ctrl ↵</kbd>
          </UButton>
        </div>
      </div>

      <!-- solte aqui -->
      <Transition enter-from-class="opacity-0" leave-to-class="opacity-0" enter-active-class="transition duration-200" leave-active-class="transition duration-200">
        <div v-if="dragging" class="pointer-events-none absolute inset-0 grid place-items-center rounded-3xl bg-primary/10 backdrop-blur-[2px]">
          <div class="pop flex flex-col items-center gap-2 text-primary">
            <UIcon name="i-lucide-arrow-down-to-line" class="size-8 animate-bounce" />
            <span class="font-medium">Solte para anexar</span>
          </div>
        </div>
      </Transition>
      <p class="mt-2 px-2 text-xs text-dimmed">Cole prints com Ctrl+V ou arraste arquivos. Áudios são guardados em Opus (o original fica em <code>.originals/</code>).</p>
    </div>

    <UModal :open="!!confirm" :title="confirm?.kind === 'import' ? 'Conversa importada' : 'Confirmar uso de IA'" @update:open="v => { if (!v) confirm = null }">
      <template #body>
        <template v-if="confirm?.kind === 'attach' && estimate">
          <p class="text-sm text-muted mb-3">Estimativa aproximada do que a IA vai fazer com esta captura:</p>
          <div class="divide-y divide-default text-sm">
            <div v-for="(l, i) in estimate.lines" :key="i" class="flex items-center gap-2 py-2">
              <UIcon :name="l.stage === 'transcribe' ? 'i-lucide-audio-lines' : 'i-lucide-sparkles'" class="size-4 text-primary" />
              <span class="flex-1">{{ l.stage === 'transcribe' ? 'Transcrição' : 'Extração' }} · {{ l.detail }} <code class="text-xs text-muted">{{ l.model }}</code></span>
              <span>{{ usd(l.cost) }}</span>
            </div>
            <div class="flex py-2 font-semibold"><span class="flex-1">Total estimado</span><span>~{{ usd(estimate.total) }}</span></div>
          </div>
          <p v-if="estimate.remaining != null" class="text-xs text-dimmed mt-2">Saldo do orçamento no mês: {{ usd(estimate.remaining) }} de {{ usd(estimate.budget) }}</p>
        </template>
        <template v-else-if="confirm?.kind === 'import'">
          <p class="text-sm">{{ confirm.count }} captura(s) nova(s) criada(s). Processar agora com IA?</p>
          <p class="text-sm mt-2">Estimativa: <strong>~{{ usd(confirm.estimateUsd) }}</strong><span v-if="confirm.note" class="text-muted"> · {{ confirm.note }}</span></p>
          <p class="text-xs text-dimmed mt-2">Você pode processar depois pela página IA.</p>
        </template>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <template v-if="confirm?.kind === 'attach'">
            <UButton color="neutral" variant="ghost" label="Cancelar" @click="confirm = null" />
            <UButton color="neutral" variant="soft" label="Salvar sem processar" @click="save(false)" />
            <UButton icon="i-lucide-sparkles" label="Salvar e processar" @click="save(true)" />
          </template>
          <template v-else>
            <UButton color="neutral" variant="soft" label="Depois" @click="confirm = null" />
            <UButton icon="i-lucide-play" label="Processar agora" @click="processImported" />
          </template>
        </div>
      </template>
    </UModal>

    <!-- recentes, por dia -->
    <div>
      <h2 class="mb-4 text-xs font-medium uppercase tracking-wider text-dimmed">Recentes</h2>
      <div v-for="(g, gi) in byDay" :key="g.day" class="relative mb-6 ps-6">
        <span class="absolute start-[5px] top-2 bottom-0 w-px bg-default" />
        <span class="absolute start-0 top-1.5 size-[11px] rounded-full bg-default ring-2 ring-accented" />
        <p class="mb-2 text-sm font-medium text-highlighted">{{ g.day }}</p>
        <div class="space-y-2">
          <div v-for="(e, i) in g.list" :key="e.id" class="rise" :style="{ '--i': Math.min(gi * 3 + i, 12) }"><EntryCard :e="e" /></div>
        </div>
      </div>
      <UEmpty v-if="!recent?.length" icon="i-lucide-inbox" title="Nada ainda" description="Comece colando algo acima." />
    </div>
  </div>
</template>
