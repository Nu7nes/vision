// Server-Sent Events: o navegador mantém esta conexão aberta e recebe cada evento do app em tempo real.
// Ao conectar, reenvia o histórico recente (marcado como replay) — o feed sobrevive a recarregar a página.
// Em reconexões o navegador manda Last-Event-ID e recebe só o que perdeu.
export default defineEventHandler(async (event) => {
  const stream = createEventStream(event)
  const q = getQuery(event)
  // após reinício do servidor (boot diferente), o "after" do cliente não vale mais: manda tudo
  const lastId = q.boot === BOOT_ID ? Number(q.after ?? 0) || 0 : 0
  const send = (data: object, id?: number) => stream.push({ ...(id ? { id: String(id) } : {}), data: JSON.stringify(data) }).catch(() => {})

  send({ type: 'hello', boot: BOOT_ID })
  for (const e of bus.recent(lastId)) send({ ...e, replay: true }, e.seq)
  send({ type: 'queue.changed', ...queueStatus(), jobs: currentJobs() })
  send({ type: 'tasks.changed', tasks: currentTasks() })

  const unsub = bus.subscribe(e => send(e, e.seq))
  const ping = setInterval(() => send({ type: 'ping' }), 25_000)
  stream.onClosed(async () => {
    clearInterval(ping)
    unsub()
    await stream.close()
  })
  return stream.send()
})
