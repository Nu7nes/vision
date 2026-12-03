import { createBus, type AppEvent } from '../lib/events'

// Barramento único do servidor. Tudo que muda o estado do app publica aqui;
// o front recebe via SSE (/api/events) e reage (toasts, atividade, recarregar dados).
// Os últimos 200 eventos ficam em memória para quem conecta/reconecta ver o histórico.
// Identifica esta execução do servidor: se mudar (reinício), a numeração dos eventos recomeçou.
export const BOOT_ID = Date.now().toString(36)
export const bus = createBus({ keep: 200, ephemeral: ['queue.changed'] })
export const emit = (type: string, data: Omit<AppEvent, 'type'> = {}) => bus.publish({ type, ...data })
