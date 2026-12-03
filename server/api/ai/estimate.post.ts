import { estimateCapture, type EstimateInput } from '../../lib/estimate'

// Estimativa (aproximada) do custo de IA de uma captura, antes de salvar.
export default defineEventHandler(async (event) => {
  const input = await readBody<EstimateInput>(event)
  const m = stageModels()
  const est = estimateCapture({
    chars: Number(input.chars) || 0, images: Number(input.images) || 0,
    audio: (input.audio ?? []).map(a => ({ name: String(a.name), seconds: Number(a.seconds) || 0 })), skipExtract: input.skipExtract,
  }, { extract: m.extract, transcribe: m.transcribe, diarize: m.diarize })
  const spent = await monthSpent()
  return { ...est, spent, budget: m.budget, remaining: m.budget ? Math.max(0, m.budget - spent) : null }
})
