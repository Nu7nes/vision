import { estimateCapture } from '../../lib/estimate'
import { documentKind } from '../../lib/documents'

// Estimativa de custo para processar capturas pendentes (todas, ou só ?ids=a,b,c).
export default defineEventHandler(async (event) => {
  const ids = String(getQuery(event).ids ?? '').split(',').filter(Boolean)
  const m = stageModels()
  const { rows } = await db().query(
    `select d.id, d.path from documents d
     where d.type = 'raw' and not exists (select 1 from documents x where x.id = d.id || '.x')
     ${ids.length ? 'and d.id = any($1)' : ''}`, ids.length ? [ids] : [])
  let total = 0
  let images = 0
  let audioMin = 0
  const waiting = rows.filter(r => !isExtracting(r.id)) // já na fila não conta como pendente
  for (const r of waiting) {
    const { entry } = await readEntry(r.path)
    let chars = entry.body.length
    const audio: { name: string, seconds: number }[] = []
    let imgs = 0
    for (const a of entry.attachments) {
      const kind = documentKind(a)
      const derived = await readDerived(a)
      if (derived) chars += derived.length
      else if (kind === 'image') imgs++
      // áudio sem transcrição: mede a duração real (ffprobe); se falhar, chuta 90s
      else if (kind === 'audio') {
        const seconds = await probeSeconds(resolveInVault(a)).catch(() => 0) || 90
        audio.push({ name: a.split('/').pop()!, seconds })
      }
    }
    images += Math.min(imgs, 8)
    audioMin += audio.reduce((s, a) => s + a.seconds / 60, 0)
    total += estimateCapture({ chars, images: imgs, audio }, { extract: m.extract, transcribe: m.transcribe, diarize: m.diarize }).total
  }
  return {
    count: waiting.length, model: m.extract, images, estimateUsd: total,
    note: audioMin ? `inclui ~${Math.round(audioMin)} min de áudio` : undefined,
  }
})
