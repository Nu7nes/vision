// Conecta ao fluxo de eventos do servidor e transforma cada evento em estado + feed + avisos.
const usd = (n?: number | null) => n == null ? '' : `US$${n.toFixed(4)}`

export default defineNuxtPlugin(() => {
  const activity = useActivity()
  const toast = useToast()
  const router = useRouter()

  let current: AppEvent | null = null // evento sendo descrito (para usar o horário dele no feed)
  const feed = (icon: string, color: string, text: string, to?: string) => {
    activity.value.feed.unshift({ at: current?.at ?? new Date().toISOString(), icon, color, text, to })
    activity.value.feed.splice(100)
  }
  const smallBatch = () => (activity.value.batch?.total ?? 0) <= 5
  // eventos de histórico (replay) só entram no feed: nada de avisos repetidos
  const _toast = toast.add
  const notify = (...a: Parameters<typeof _toast>) => { if (!current?.replay) _toast(...a) }

  const describe: Record<string, (e: AppEvent) => void> = {
    'capture.created': e => feed('i-lucide-inbox', 'text-muted', `Captura salva: ${e.title}`, `/e/${e.id}`),
    'import.done': (e) => {
      feed('i-lucide-message-circle', 'text-success', `WhatsApp ${e.chat}: ${e.newMessages} mensagens novas → ${e.captures} capturas`)
    },
    'job.queued': e => feed('i-lucide-list-plus', 'text-muted', `Na fila: ${e.title}`, `/e/${e.id}`),
    'job.started': e => feed('i-lucide-loader', 'text-primary', `Processando: ${e.title}`, `/e/${e.id}`),
    'job.step': e => feed('i-lucide-chevron-right', 'text-dimmed', `${e.title} — ${e.step}`, `/e/${e.id}`),
    'job.done': (e) => {
      const summary = `${e.facts} fatos · ${e.inferences} inferências · ${e.questions} perguntas · ${usd(e.cost)}`
      feed('i-lucide-circle-check', 'text-success', `Processado: ${e.title} (${summary})`, `/e/${e.id}`)
      if (smallBatch()) {
        notify({ title: `Processado: ${e.title}`, description: summary, color: 'success', icon: 'i-lucide-sparkles',
          actions: [{ label: 'Ver', onClick: () => { router.push(`/e/${e.id}`) } }] })
      }
      if (e.escalation) notify({ title: 'Extração escalada', description: e.escalation, color: 'warning', icon: 'i-lucide-trending-up' })
    },
    'job.failed': (e) => {
      feed('i-lucide-circle-x', 'text-error', `Falhou: ${e.title} — ${e.error}`, `/e/${e.id}`)
      if (!e.budget) notify({ title: `Falha ao processar: ${e.title}`, description: e.error, color: 'error', icon: 'i-lucide-circle-x' })
    },
    'batch.done': (e) => {
      feed('i-lucide-flag', 'text-success', `Lote concluído: ${e.done}/${e.total} (${e.failed} falhas) · ${usd(e.cost)}`)
      notify({ title: 'Lote concluído', description: `${e.done} de ${e.total} processadas${e.failed ? `, ${e.failed} falharam` : ''} · ${usd(e.cost)}`,
        color: e.failed ? 'warning' : 'success', icon: 'i-lucide-flag', duration: 10000 })
    },
    'ai.call': e => feed(e.status === 'ok' ? 'i-lucide-cpu' : 'i-lucide-cpu', e.status === 'ok' ? 'text-dimmed' : 'text-error',
      `IA ${e.stage} · ${e.model}${e.status !== 'ok' ? ` · ${e.status}` : ''} ${usd(e.cost)}`, e.captureId ? `/e/${e.captureId}` : '/ai'),
    'budget.downgraded': e => feed('i-lucide-trending-down', 'text-warning', `Orçamento: ${e.reason}`, '/ai'),
    'budget.paused': (e) => {
      feed('i-lucide-ban', 'text-error', `IA pausada: ${e.reason}`, '/ai')
      notify({ title: 'IA pausada', description: e.reason, color: 'error', icon: 'i-lucide-ban', duration: 0 })
    },
    'item.updated': e => feed('i-lucide-check-check', 'text-muted', `Item ${e.status === 'confirmed' ? 'confirmado' : e.status === 'rejected' ? 'rejeitado' : 'reaberto'}`, e.captureId ? `/e/${e.captureId}` : undefined),
    'wiki.progress': e => feed('i-lucide-pen-line', 'text-primary', `Wiki: escrevendo ${e.current} (${e.done + e.failed + 1}/${e.slugs.length})`, `/wiki/${e.current}`),
    'wiki.failed': (e) => {
      feed('i-lucide-circle-x', 'text-error', `Wiki: falhou ${e.slug} — ${e.error}`, `/wiki/${e.slug}`)
      notify({ title: `Wiki: falha em ${e.slug}`, description: e.error, color: 'error', icon: 'i-lucide-circle-x' })
    },
    'wiki.done': (e) => {
      feed('i-lucide-book-open-check', 'text-success', `Wiki: ${e.done} página(s) escrita(s) · ${usd(e.cost)}`, '/wiki')
      notify({ title: 'Wiki: rascunhos prontos', description: `${e.done} página(s) para revisar${e.failed ? `, ${e.failed} falharam` : ''} · ${usd(e.cost)}`,
        color: e.failed ? 'warning' : 'success', icon: 'i-lucide-book-open-check', duration: 10000 })
    },
    'task.done': (e) => {
      feed('i-lucide-circle-check', 'text-success', `${e.title}${e.summary ? ` — ${e.summary}` : ''}`, e.to)
      notify({ title: 'Concluído', description: `${e.title}${e.summary ? ` · ${e.summary}` : ''}`, color: 'success', icon: 'i-lucide-circle-check',
        actions: e.to ? [{ label: 'Ver', onClick: () => { navigateTo(e.to) } }] : undefined })
    },
    'task.failed': (e) => {
      feed('i-lucide-circle-x', 'text-error', `Falhou: ${e.title} — ${e.error}`, e.to)
      notify({ title: 'Falhou', description: `${e.title}: ${e.error}`, color: 'error', icon: 'i-lucide-circle-x' })
    },
    'people.changed':() => feed('i-lucide-users', 'text-muted', 'Pessoas atualizadas', '/people'),
  }

  let es: EventSource | null = null
  let retry = 1000
  let lastSeq = 0 // último evento visto: na reconexão pede só o que perdeu e ignora repetidos
  let boot = ''   // execução do servidor; se mudar, a numeração recomeçou
  const connect = () => {
    es = new EventSource(`/api/events${boot ? `?boot=${boot}&after=${lastSeq}` : ''}`)
    es.onopen = () => { activity.value.connected = true; retry = 1000 }
    es.onerror = () => {
      activity.value.connected = false
      es?.close()
      setTimeout(connect, retry)
      retry = Math.min(retry * 2, 15000)
    }
    es.onmessage = (msg) => {
      const e = JSON.parse(msg.data) as AppEvent
      if (e.type === 'ping') return
      if (e.type === 'hello') {
        if (e.boot !== boot) { boot = e.boot; lastSeq = 0 }
        return
      }
      if (e.seq) {
        if (e.seq <= lastSeq) return
        lastSeq = e.seq
      }
      current = e
      if (e.type === 'tasks.changed') activity.value.tasks = e.tasks ?? []
      if (e.type === 'queue.changed') {
        activity.value.jobs = e.jobs ?? []
        activity.value.queue = { pending: e.pending, active: e.active, paused: e.paused }
        if (e.batch) activity.value.batch = e.batch
      }
      if (e.type === 'job.started' || e.type === 'job.step') {
        const j = activity.value.jobs.find(x => x.id === e.id)
        if (j) { j.status = 'running'; if (e.step) j.step = e.step }
      }
      describe[e.type]?.(e)
      if (!e.replay) dispatchAppEvent(e) // histórico não dispara recarregamentos nas páginas
      current = null
    }
  }
  connect()
})
