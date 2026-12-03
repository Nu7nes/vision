<script setup lang="ts">
interface Person { id?: string, name: string, aliases: string[], role?: string, me?: boolean, notes?: string }
const toast = useToast()
const { data, refresh } = await useFetch<{ people: Person[], unknown: { name: string, messages: number }[] }>('/api/people')
onAppEvent(['people.changed', 'import.done'], debounce(() => refresh(), 300))

const editing = ref<Person | null>(null)
const hasMe = computed(() => data.value?.people.some(p => p.me))

function newPerson(fromAlias?: string) {
  editing.value = { name: fromAlias?.replace(/\s*\(.*\)$/, '') ?? '', aliases: fromAlias ? [fromAlias] : [], me: false }
}

async function save() {
  if (!editing.value?.name.trim()) return
  try {
    await $fetch('/api/people', { method: 'POST', body: editing.value })
    toast.add({ title: 'Pessoa salva', color: 'success', icon: 'i-lucide-check' })
    editing.value = null
  } catch (e: any) {
    toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })
  }
}

async function linkAlias(alias: string, personId: string) {
  const p = data.value?.people.find(x => x.id === personId)
  if (!p) return
  await $fetch('/api/people', { method: 'POST', body: { ...p, aliases: [...p.aliases, alias] } })
  toast.add({ title: `"${alias}" ligado a ${p.name}`, color: 'success', icon: 'i-lucide-link' })
}

async function remove(p: Person) {
  await $fetch(`/api/people/${p.id}`, { method: 'DELETE' })
}

const linkTargets = computed(() => (data.value?.people ?? []).map(p => ({ label: p.name, value: p.id! })))

// ---------- interface ----------
const people = computed(() => [...(data.value?.people ?? [])].sort((a, b) => Number(!!b.me) - Number(!!a.me) || a.name.localeCompare(b.name, 'pt-BR')))
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('')
const TINTS = ['bg-primary/15 text-primary', 'bg-info/15 text-info', 'bg-success/15 text-success', 'bg-warning/15 text-warning', 'bg-error/10 text-error', 'bg-elevated text-highlighted']
const tint = (n: string) => TINTS[[...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length]
const { data: wiki } = useFetch<any>('/api/wiki', { server: false })
const pageOf = (p: Person) => (wiki.value?.pages ?? []).find((w: any) => w.kind === 'pessoa' && w.status !== 'proposed' && (w.title === p.name || w.aliases?.includes(p.name)))?.slug
</script>

<template>
  <div class="space-y-10">
    <div class="rise flex flex-wrap items-end gap-3">
      <div>
        <h1 class="text-3xl font-semibold tracking-tight text-highlighted">Pessoas</h1>
        <p class="mt-1 text-muted">Quem aparece nas conversas e como. Ligar apelidos ajuda a IA a saber quem disse o quê.</p>
      </div>
      <UButton class="ms-auto" icon="i-lucide-plus" label="Adicionar" @click="newPerson()" />
    </div>

    <!-- quem é você -->
    <div v-if="!hasMe" class="rise flex flex-wrap items-center gap-4 rounded-3xl bg-primary/8 p-5" style="--i: 1">
      <span class="grid size-11 place-items-center rounded-2xl bg-primary/15"><UIcon name="i-lucide-user-round" class="size-5 text-primary" /></span>
      <div class="min-w-48 flex-1">
        <p class="font-medium text-highlighted">Quem é você?</p>
        <p class="text-sm text-muted">Cadastre-se com os nomes que aparecem nas conversas, para a IA saber quando é você falando.</p>
      </div>
      <UButton label="Me cadastrar" @click="editing = { name: '', aliases: [], me: true }" />
    </div>

    <!-- nomes soltos -->
    <section v-if="data?.unknown.length">
      <h2 class="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-dimmed">
        <span class="size-1.5 rounded-full bg-warning" /> Nomes sem pessoa ligada ({{ data.unknown.length }})
      </h2>
      <div class="flex flex-wrap gap-2">
        <AnimatePresence :initial="false">
          <Motion v-for="u in data.unknown" :key="u.name" layout :exit="{ opacity: 0, scale: .9 }"
            class="flex items-center gap-2 rounded-2xl bg-elevated/50 py-1.5 pe-1.5 ps-3 text-sm">
            <span class="font-medium">{{ u.name }}</span>
            <span class="text-xs tabular-nums text-dimmed">{{ u.messages }} msg</span>
            <UDropdownMenu :items="[[...linkTargets.map(t => ({ label: `É ${t.label}`, icon: 'i-lucide-link', onSelect: () => linkAlias(u.name, t.value) }))], [{ label: 'Nova pessoa', icon: 'i-lucide-user-plus', onSelect: () => newPerson(u.name) }]]">
              <UButton size="xs" color="neutral" variant="ghost" trailing-icon="i-lucide-chevron-down" label="Ligar" />
            </UDropdownMenu>
          </Motion>
        </AnimatePresence>
      </div>
    </section>

    <!-- pessoas -->
    <section>
      <h2 class="mb-3 text-xs font-medium uppercase tracking-wider text-dimmed">Cadastradas ({{ people.length }})</h2>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div v-for="(p, i) in people" :key="p.id" class="rise group relative rounded-3xl bg-default p-5 ring-1 ring-default transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5 hover:ring-accented"
          :class="{ 'ring-primary/40': p.me }" :style="{ '--i': Math.min(i, 10) }">
          <div class="flex items-start gap-3">
            <span class="grid size-11 shrink-0 place-items-center rounded-2xl text-sm font-semibold" :class="tint(p.name)">{{ initials(p.name) }}</span>
            <div class="min-w-0 flex-1">
              <p class="flex items-center gap-2 font-medium text-highlighted">
                <span class="truncate">{{ p.name }}</span>
                <span v-if="p.me" class="rounded-md bg-primary/15 px-1.5 text-[11px] text-primary">você</span>
              </p>
              <p v-if="p.role" class="truncate text-sm text-muted">{{ p.role }}</p>
            </div>
            <UDropdownMenu :items="[[{ label: 'Editar', icon: 'i-lucide-pencil', onSelect: () => editing = { ...p, aliases: [...p.aliases] } },
                                     { label: 'Remover', icon: 'i-lucide-trash', color: 'error', onSelect: () => remove(p) }]]">
              <UButton icon="i-lucide-ellipsis" color="neutral" variant="ghost" size="sm" class="opacity-0 transition-opacity group-hover:opacity-100" />
            </UDropdownMenu>
          </div>
          <div v-if="p.aliases.length" class="mt-4 flex flex-wrap gap-1">
            <span v-for="a in p.aliases" :key="a" class="rounded-md bg-elevated px-2 py-0.5 text-xs text-muted">{{ a }}</span>
          </div>
          <NuxtLink v-if="pageOf(p)" :to="`/wiki/${pageOf(p)}`" class="mt-4 inline-flex items-center gap-1 text-sm text-primary hover:underline underline-offset-2">
            Página na wiki <UIcon name="i-lucide-arrow-right" class="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </NuxtLink>
        </div>
      </div>
    </section>

    <UModal :open="!!editing" :title="editing?.id ? 'Editar pessoa' : 'Nova pessoa'" @update:open="v => { if (!v) editing = null }">
      <template #body>
        <div v-if="editing" class="space-y-3">
          <UFormField label="Nome completo"><UInput v-model="editing.name" class="w-full" autofocus /></UFormField>
          <UFormField label="Como aparece nas conversas" help="Apelidos e nomes exibidos no WhatsApp (Enter para adicionar)">
            <UInputTags v-model="editing.aliases" class="w-full" />
          </UFormField>
          <UFormField label="Função / contexto"><UInput v-model="editing.role" class="w-full" placeholder="ex.: Dev atual da logística" /></UFormField>
          <UFormField label="Notas"><UTextarea v-model="editing.notes" class="w-full" :rows="3" /></UFormField>
          <UCheckbox v-model="editing.me" label="Sou eu" />
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="editing = null" />
          <UButton icon="i-lucide-check" label="Salvar" @click="save" />
        </div>
      </template>
    </UModal>
  </div>
</template>
