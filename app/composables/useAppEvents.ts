// Eventos do servidor (SSE) disponíveis para qualquer página/componente.
export interface AppEvent { type: string, seq?: number, at?: string, [k: string]: any }
export interface Job { id: string, title: string, status: 'queued' | 'running', step?: string }
export interface FeedItem { at: string, icon: string, color: string, text: string, to?: string }

type Handler = (e: AppEvent) => void
const handlers = new Set<{ types: string[] | null, fn: Handler }>()

export function dispatchAppEvent(e: AppEvent) {
  for (const h of handlers) {
    if (!h.types || h.types.includes(e.type)) {
      try { h.fn(e) } catch (err) { console.error('[events]', err) }
    }
  }
}

/** Reage a eventos do servidor; o registro é desfeito automaticamente ao sair da página. */
export function onAppEvent(types: string | string[] | null, fn: Handler) {
  const h = { types: types == null ? null : ([] as string[]).concat(types), fn }
  handlers.add(h)
  if (getCurrentInstance()) onUnmounted(() => handlers.delete(h))
  return () => handlers.delete(h)
}

export const useActivity = () => useState('activity', () => ({
  connected: false,
  jobs: [] as Job[],
  tasks: [] as { id: string, title: string, to?: string, step?: string }[],
  queue: { pending: 0, active: 0, paused: null as string | null },
  batch: null as null | { total: number, done: number, failed: number, cost: number },
  feed: [] as FeedItem[],
}))

/** Agrupa várias chamadas seguidas em uma só (ex.: recarregar dados após rajada de eventos). */
export function debounce<T extends (...a: any[]) => void>(fn: T, ms = 300) {
  let t: ReturnType<typeof setTimeout> | undefined
  return (...a: Parameters<T>) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) }
}
