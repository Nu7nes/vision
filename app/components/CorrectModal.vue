<script setup lang="ts">
// Corrigir um item: escreve a versão certa; se for regra geral, vira termo do glossário (vale para toda a IA).
// Depois oferece reavaliar os itens afetados (estima o custo antes).
import { searchTerms } from '~~/server/lib/corrections'

const { current, close, saved } = useCorrect()
const toast = useToast()
const open = computed({ get: () => !!current.value, set: (v) => { if (!v) close() } })
const step = ref<'write' | 'review'>('write')
const text = ref('')
const global = ref(false)
const term = ref('')
const meaning = ref('')
const busy = ref(false)
const correction = ref<any>(null)
const est = ref<{ items: number, cost: number, model: string, sample: string[] } | null>(null)

watch(current, (it) => {
  if (!it) return
  step.value = 'write'
  text.value = ''
  global.value = false
  term.value = ''
  meaning.value = ''
  correction.value = null
  est.value = null
})
// sugestões de termo: identificadores e siglas do próprio item
const suggestions = computed(() => current.value ? searchTerms(`${current.value.statement} ${current.value.quote ?? ''}`).slice(0, 6) : [])
watch(global, (g) => { if (g && !meaning.value) meaning.value = text.value })

const usd = (n: number) => `US$${n < 0.01 ? n.toFixed(4) : n.toFixed(3)}`
const fail = (e: any) => toast.add({ title: 'Erro', description: e.data?.message || e.message, color: 'error' })

async function save() {
  if (!text.value.trim() || busy.value) return
  busy.value = true
  try {
    correction.value = await $fetch(`/api/items/${current.value!.id}/correct`, {
      method: 'POST', body: { text: text.value, ...(global.value ? { term: term.value, meaning: meaning.value } : {}) },
    })
    saved.value = current.value!.id
    step.value = 'review'
    // a correção já está salva; se a estimativa falhar, dá para reavaliar depois em Correções
    est.value = await $fetch<any>(`/api/corrections/${correction.value.id}/review`, { method: 'POST', body: { dryRun: true } }).catch(() => null)
  } catch (e) { fail(e) } finally { busy.value = false }
}
async function review() {
  busy.value = true
  try {
    await $fetch<any>(`/api/corrections/${correction.value.id}/review`, { method: 'POST', body: {} })
    toast.add({ title: 'Reavaliando em segundo plano', description: 'Acompanhe em Em andamento. Aviso quando terminar.', icon: 'i-lucide-loader' })
    close()
  } catch (e) { fail(e) } finally { busy.value = false }
}
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-xl' }">
    <template #content>
      <div class="p-6">
        <AnimatePresence mode="wait">
          <!-- 1) escrever a correção -->
          <Motion v-if="step === 'write'" key="w" :initial="{ opacity: 0, x: -16 }" :animate="{ opacity: 1, x: 0 }" :exit="{ opacity: 0, x: -16 }" class="space-y-5">
            <div>
              <p class="text-lg font-semibold text-highlighted">Corrigir</p>
              <p class="mt-1 text-sm text-muted">A sua versão vira um fato confirmado e o item errado sai de circulação (fica no histórico).</p>
            </div>
            <div class="rounded-2xl bg-elevated/50 px-4 py-3 text-sm text-muted line-through decoration-error/40">{{ current?.statement }}</div>
            <UTextarea v-model="text" autofocus autoresize :rows="3" class="w-full" placeholder="Como é de verdade? Ex.: tbl_log_ é o prefixo das tabelas da logística, não de logs."
              @keydown.ctrl.enter="save" @keydown.meta.enter="save" />

            <!-- glossário -->
            <div class="rounded-2xl ring-1 ring-default p-4 transition-colors" :class="{ 'bg-primary/5 ring-primary/30': global }">
              <USwitch v-model="global" label="Vale para toda a base (glossário)" description="Regras gerais: prefixos, siglas, nomes de sistemas. A IA passa a seguir em extrações, wiki e perguntas." />
              <AnimatePresence>
                <Motion v-if="global" :initial="{ height: 0, opacity: 0 }" :animate="{ height: 'auto', opacity: 1 }" :exit="{ height: 0, opacity: 0 }" class="overflow-hidden">
                  <div class="space-y-2 pt-4">
                    <div v-if="suggestions.length" class="flex flex-wrap items-center gap-1.5 text-xs">
                      <span class="text-dimmed">termo:</span>
                      <button v-for="s in suggestions" :key="s" type="button" class="rounded-md px-2 py-0.5 font-mono transition-colors"
                        :class="term === s ? 'bg-primary text-inverted' : 'bg-elevated hover:bg-accented/40'" @click="term = s">{{ s }}</button>
                    </div>
                    <UInput v-model="term" placeholder="Termo (ex.: tbl_log_)" class="w-full font-mono" />
                    <UTextarea v-model="meaning" autoresize :rows="2" placeholder="O que significa" class="w-full" />
                  </div>
                </Motion>
              </AnimatePresence>
            </div>

            <div class="flex justify-end gap-2">
              <UButton color="neutral" variant="ghost" label="Cancelar" @click="close" />
              <UButton icon="i-lucide-check" :loading="busy" :disabled="!text.trim() || (global && (!term.trim() || !meaning.trim()))" @click="save">
                Salvar correção <kbd class="ms-1">Ctrl ↵</kbd>
              </UButton>
            </div>
          </Motion>

          <!-- 2) reavaliar o que pode ter o mesmo engano -->
          <Motion v-else key="r" :initial="{ opacity: 0, x: 16 }" :animate="{ opacity: 1, x: 0 }" :exit="{ opacity: 0, x: 16 }" class="space-y-5">
            <div class="flex items-start gap-3">
              <span class="pop grid size-10 shrink-0 place-items-center rounded-full bg-success/15"><UIcon name="i-lucide-check" class="size-5 text-success" /></span>
              <div>
                <p class="text-lg font-semibold text-highlighted">Correção salva</p>
                <p class="mt-1 text-sm text-muted">{{ correction?.term ? `"${correction.term}" entrou no glossário. ` : '' }}As próximas análises já seguem isso.</p>
              </div>
            </div>
            <div v-if="est?.items" class="rounded-2xl bg-elevated/50 p-4">
              <p class="text-sm font-medium text-highlighted">{{ est.items }} item(ns) podem ter o mesmo engano</p>
              <ul class="mt-2 space-y-1 text-sm text-muted">
                <li v-for="s in est.sample" :key="s" class="truncate">· {{ s }}</li>
              </ul>
              <p class="mt-3 text-xs text-dimmed">A IA reavalia cada um e propõe manter, reescrever ou descartar. Nada muda sem você aprovar. ~{{ usd(est.cost) }} com {{ est.model }}.</p>
            </div>
            <p v-else class="text-sm text-muted">Não achei outros itens com o mesmo assunto.</p>
            <div class="flex justify-end gap-2">
              <UButton color="neutral" variant="ghost" :label="est?.items ? 'Depois' : 'Fechar'" @click="close" />
              <UButton v-if="est?.items" icon="i-lucide-sparkles" :loading="busy" :label="`Reavaliar (~${usd(est.cost)})`" @click="review" />
            </div>
          </Motion>
        </AnimatePresence>
      </div>
    </template>
  </UModal>
</template>
