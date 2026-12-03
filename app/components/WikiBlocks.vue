<script setup lang="ts">
// Desenha os blocos da wiki (recursivo: callouts e recolhíveis têm blocos dentro).
import { pageSlug, type Block, type Inline } from '~~/server/lib/wiki'

const props = defineProps<{ blocks: (Block & { i?: number })[], citations: Record<string, any>, numbers: Map<string, number>, existing: string[], animate?: boolean }>()
const kindLabel: Record<string, string> = { fact: 'Fato', inference: 'Inferência', question: 'Pergunta' }
const anim = (i?: number) => props.animate && i != null ? { class: 'rise', style: { '--i': Math.min(i, 10) } } : {}
const plain = (inl: Inline[]) => inl.map(x => 'v' in x ? x.v : x.t === 'link' ? x.title : '').join('').trim()

// agrupa itens de lista seguidos do mesmo tipo
const LIST = new Set(['li', 'ol', 'todo'])
const groups = computed(() => {
  const out: { list?: string, blocks: (Block & { i?: number })[] }[] = []
  for (const b of props.blocks) {
    const last = out.at(-1)
    if (LIST.has(b.type) && last?.list === b.type) last.blocks.push(b)
    else out.push({ list: LIST.has(b.type) ? b.type : undefined, blocks: [b] })
  }
  return out
})

const CALLOUT: Record<string, { icon: string, cls: string, ic: string }> = {
  info: { icon: 'i-lucide-info', cls: 'bg-info/8', ic: 'text-info' },
  tip: { icon: 'i-lucide-lightbulb', cls: 'bg-success/8', ic: 'text-success' },
  warning: { icon: 'i-lucide-triangle-alert', cls: 'bg-warning/10', ic: 'text-warning' },
  danger: { icon: 'i-lucide-octagon-alert', cls: 'bg-error/8', ic: 'text-error' },
  note: { icon: 'i-lucide-sticky-note', cls: 'bg-elevated/70', ic: 'text-muted' },
}
const toggles = useOpenToggles()
const mounted = ref(false) // só aplica o que foi lembrado depois de montar (hidratação)
onMounted(() => { mounted.value = true })
const copied = ref<number | null>(null)
function copy(text: string, i: number) { navigator.clipboard?.writeText(text); copied.value = i; setTimeout(() => { copied.value = null }, 1200) }
</script>

<template>
  <template v-for="(g, gi) in groups" :key="gi">
    <!-- listas -->
    <ul v-if="g.list === 'li'" class="space-y-1">
      <li v-for="(b, bi) in g.blocks" :key="bi" v-bind="anim(b.i)" class="relative ps-5" :style="{ marginInlineStart: `${(b.level ?? 0) * 1.25}rem` }">
        <span class="absolute start-1 top-[0.7em] size-1.5 rounded-full" :class="b.level ? 'ring-1 ring-current opacity-60' : 'bg-current opacity-50'" />
        <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
      </li>
    </ul>
    <ol v-else-if="g.list === 'ol'" class="space-y-1">
      <li v-for="(b, bi) in g.blocks" :key="bi" v-bind="anim(b.i)" class="relative ps-7" :style="{ marginInlineStart: `${(b.level ?? 0) * 1.25}rem` }">
        <span class="absolute start-0 top-0 w-5 text-end tabular-nums text-muted">{{ bi + 1 }}.</span>
        <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
      </li>
    </ol>
    <ul v-else-if="g.list === 'todo'" class="space-y-1.5">
      <li v-for="(b, bi) in g.blocks" :key="bi" v-bind="anim(b.i)" class="flex items-start gap-2.5" :style="{ marginInlineStart: `${(b.level ?? 0) * 1.25}rem` }">
        <span class="mt-[0.3em] grid size-4 shrink-0 place-items-center rounded-[5px] ring-1 transition-colors"
          :class="b.checked ? 'bg-primary ring-primary text-inverted' : 'ring-accented'">
          <UIcon v-if="b.checked" name="i-lucide-check" class="size-3" />
        </span>
        <span :class="{ 'text-muted line-through decoration-dimmed': b.checked }">
          <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
        </span>
      </li>
    </ul>

    <template v-else>
    <template v-for="(b, bi) in g.blocks" :key="bi">
      <h2 v-if="b.type === 'h2'" :id="pageSlug(plain(b.inline))" v-bind="anim(b.i)" class="scroll-mt-24 pt-5 text-xl font-semibold tracking-tight text-highlighted">
        <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
      </h2>
      <h3 v-else-if="b.type === 'h3'" :id="pageSlug(plain(b.inline))" v-bind="anim(b.i)" class="scroll-mt-24 pt-3 font-semibold text-highlighted">
        <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
      </h3>
      <p v-else-if="b.type === 'p'" v-bind="anim(b.i)">
        <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
      </p>
      <!-- "Mudou:" e citações livres -->
      <blockquote v-else-if="b.type === 'quote'" v-bind="anim(b.i)" class="rounded-xl bg-warning/10 ring-1 ring-warning/20 px-4 py-2.5">
        <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
      </blockquote>
      <div v-else-if="b.type === 'callout'" v-bind="anim(b.i)" class="flex gap-3 rounded-xl px-4 py-3" :class="CALLOUT[b.variant!]?.cls">
        <UIcon :name="CALLOUT[b.variant!]?.icon ?? 'i-lucide-sticky-note'" class="mt-[0.2em] size-[1.15em] shrink-0" :class="CALLOUT[b.variant!]?.ic" />
        <div class="min-w-0 flex-1 space-y-2">
          <p v-if="b.title" class="font-medium text-highlighted">
            <WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
          </p>
          <WikiBlocks :blocks="b.children ?? []" :citations="citations" :numbers="numbers" :existing="existing" />
        </div>
      </div>
      <details v-else-if="b.type === 'toggle'" v-bind="anim(b.i)" :open="mounted && toggles.isOpen(b.title ?? '')" @toggle="(e: Event) => toggles.set(b.title ?? '', (e.target as HTMLDetailsElement).open)" class="group/t rounded-xl transition-colors open:bg-elevated/30">
        <summary class="flex list-none items-center gap-2 rounded-xl px-2 py-1.5 -mx-2 hover:bg-elevated/50 transition-colors [&::-webkit-details-marker]:hidden">
          <UIcon name="i-lucide-chevron-right" class="size-4 text-muted transition-transform duration-300 group-open/t:rotate-90" />
          <span class="font-medium"><WikiInline :inline="b.inline" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" /></span>
        </summary>
        <div class="space-y-3 ps-6 pe-2 pb-3 pt-1">
          <WikiBlocks :blocks="b.children ?? []" :citations="citations" :numbers="numbers" :existing="existing" />
        </div>
      </details>
      <div v-else-if="b.type === 'table'" v-bind="anim(b.i)" class="overflow-x-auto rounded-xl ring-1 ring-default">
        <table class="w-full text-sm">
          <thead v-if="b.rows?.length" class="bg-elevated/60">
            <tr><th v-for="(c, ci) in b.rows[0]" :key="ci" class="px-3 py-2 text-start font-medium text-highlighted">
              <WikiInline :inline="c" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
            </th></tr>
          </thead>
          <tbody class="divide-y divide-default">
            <tr v-for="(r, ri) in b.rows?.slice(1)" :key="ri" class="hover:bg-elevated/30 transition-colors">
              <td v-for="(c, ci) in r" :key="ci" class="px-3 py-2 align-top">
                <WikiInline :inline="c" :citations="citations" :numbers="numbers" :existing="existing" :kind-label="kindLabel" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else-if="b.type === 'code'" v-bind="anim(b.i)" class="group/c relative rounded-xl bg-elevated/70">
        <span v-if="b.lang" class="absolute start-3 top-2 text-[10px] uppercase tracking-wider text-dimmed">{{ b.lang }}</span>
        <button type="button" class="absolute end-2 top-1.5 rounded-md px-2 py-1 text-xs text-muted opacity-0 group-hover/c:opacity-100 hover:bg-default transition-all" @click="copy(b.text ?? '', b.i ?? bi)">
          {{ copied === (b.i ?? bi) ? 'copiado' : 'copiar' }}
        </button>
        <pre class="overflow-x-auto px-4 pb-3 text-[13px] leading-6 font-mono" :class="b.lang ? 'pt-7' : 'pt-3'"><code>{{ b.text }}</code></pre>
      </div>
      <hr v-else-if="b.type === 'hr'" class="my-2 border-default">
    </template>
    </template>
  </template>
</template>
