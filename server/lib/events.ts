export interface AppEvent { type: string, [k: string]: unknown }
export interface StampedEvent extends AppEvent { seq: number, at: string }

export function createBus(opts: { keep?: number, ephemeral?: string[] } = {}) {
  const keep = opts.keep ?? 0
  const ephemeral = new Set(['ping', ...(opts.ephemeral ?? [])])
  const subs = new Set<(e: StampedEvent) => void>()
  const history: StampedEvent[] = []
  let seq = 0
  return {
    subscribe(fn: (e: StampedEvent) => void) { subs.add(fn); return () => { subs.delete(fn) } },
    publish(e: AppEvent) {
      const stamped = { ...e, seq: ++seq, at: new Date().toISOString() } as StampedEvent
      if (keep && !ephemeral.has(e.type)) {
        history.push(stamped)
        if (history.length > keep) history.splice(0, history.length - keep)
      }
      for (const fn of subs) {
        try { fn(stamped) } catch (err) { console.error('[events] inscrito falhou:', err) }
      }
      return stamped
    },
    /** Eventos guardados (mais antigo → mais novo), opcionalmente só os posteriores a um seq. */
    recent(afterSeq = 0) { return history.filter(e => e.seq > afterSeq) },
    get size() { return subs.size },
  }
}

export const formatSse = (e: StampedEvent) => `id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`
