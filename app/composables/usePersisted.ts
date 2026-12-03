// Estado que o navegador lembra (localStorage). Lê só no cliente, depois de montar, para não quebrar a hidratação.
export function usePersisted<T>(key: string, initial: T) {
  const state = ref(initial) as Ref<T>
  onMounted(() => {
    try { const v = localStorage.getItem(`vision.${key}`); if (v != null) state.value = JSON.parse(v) } catch {}
    watch(state, v => localStorage.setItem(`vision.${key}`, JSON.stringify(v)), { deep: true })
  })
  return state
}

/** Recolhíveis abertos nos documentos (um mapa só, compartilhado entre componentes). */
export function useOpenToggles() {
  const map = useState<Record<string, boolean>>('open-toggles', () => ({}))
  const loaded = useState('open-toggles-loaded', () => false)
  if (import.meta.client && !loaded.value) {
    loaded.value = true
    try { map.value = JSON.parse(localStorage.getItem('vision.wiki.toggles') ?? '{}') } catch {}
  }
  const route = useRoute()
  const key = (title: string) => `${route.path}::${title}`
  return {
    isOpen: (title: string) => !!map.value[key(title)],
    set: (title: string, open: boolean) => {
      if (open) map.value[key(title)] = true
      else delete map.value[key(title)]
      if (import.meta.client) localStorage.setItem('vision.wiki.toggles', JSON.stringify(map.value))
    },
  }
}
