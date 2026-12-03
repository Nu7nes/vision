// Tarefas em segundo plano (reavaliações etc.): a API devolve na hora e o progresso aparece em "Em andamento".
export interface Task { id: string, title: string, to?: string, step?: string, startedAt: string }
const tasks = new Map<string, Task>()
export const currentTasks = () => [...tasks.values()]
const changed = () => emit('tasks.changed', { tasks: currentTasks() })

/** Roda fn sem bloquear a requisição. fn recebe step() para mostrar a etapa atual. */
export function runTask<T>(t: { id: string, title: string, to?: string }, fn: (step: (s: string) => void) => Promise<T>, summary?: (r: T) => string) {
  if (tasks.has(t.id)) throw createError({ statusCode: 409, message: 'isso já está rodando' })
  tasks.set(t.id, { ...t, startedAt: new Date().toISOString(), step: 'iniciando…' })
  changed()
  const step = (s: string) => { const x = tasks.get(t.id); if (x) { x.step = s; changed() } }
  ;(async () => {
    try {
      const r = await fn(step)
      emit('task.done', { id: t.id, title: t.title, to: t.to, summary: summary?.(r) })
    } catch (e: any) {
      emit('task.failed', { id: t.id, title: t.title, to: t.to, error: e.message })
    } finally {
      tasks.delete(t.id)
      changed()
    }
  })()
  return { queued: true, id: t.id }
}
