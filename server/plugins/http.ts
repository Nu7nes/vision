import { Agent, setGlobalDispatcher } from 'undici'

// O fetch do Node desiste após 300s esperando resposta (headersTimeout padrão do undici).
// Transcrições longas com diarização passam disso; os limites por chamada ficam no $fetch (timeout).
export default defineNitroPlugin(() => {
  setGlobalDispatcher(new Agent({ headersTimeout: 15 * 60_000, bodyTimeout: 15 * 60_000 }))
})
