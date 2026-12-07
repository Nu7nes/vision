// Converte anexos em texto (PDF, planilha, áudio...). O resultado fica em cache como "<anexo>.txt"
// no vault — versionado e nunca recalculado (transcrição custa dinheiro).
// Retranscrições guardam a versão anterior em "<anexo>.versions/" para comparação.
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { documentKind, pdfToText, sheetToText } from '../lib/documents'
import { planSegments, mergeDiarized } from '../lib/audio'
import { isDiarizeModel, transcriptHeader, parseTranscriptHeader } from '../lib/transcription'
import { parseSilences, planChunks, suspicions, joinSegments, type Segment } from '../lib/review'

const exec = promisify(execFile)
export const derivedPath = (rel: string) => `${rel}.txt`
const versionsDir = (rel: string) => `${rel}.versions`
export const segmentsPath = (rel: string) => `${rel}.segments.json`

export async function readSegments(rel: string): Promise<Segment[] | null> {
  try { return JSON.parse(await fs.readFile(resolveInVault(segmentsPath(rel)), 'utf8')) } catch { return null }
}

export async function readDerived(rel: string) {
  try { return await fs.readFile(resolveInVault(derivedPath(rel)), 'utf8') } catch { return null }
}

export async function probeSeconds(file: string) {
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Number(stdout.trim()) || 0
}

/** Modelo padrão: notas de voz/áudios curtos → barato; gravações longas → com identificação de falantes. */
export function defaultTranscribeModel(name: string, seconds: number) {
  const m = stageModels()
  return m.diarize && !/^PTT-/i.test(name) && seconds > 120 ? m.diarize : m.transcribe
}

// Escolha de modelo para a próxima transcrição de um anexo (definida ao pedir "retranscrever")
const modelOverride = new Map<string, string>()

/** Vocabulário para o modelo (nomes de pessoas cadastradas): melhora a grafia de nomes próprios. */
async function vocabularyPrompt() {
  const people = await listPeople()
  const names = people.flatMap(p => [p.name, ...p.aliases]).filter(Boolean)
  return names.length ? `Conversa de trabalho em português do Brasil sobre logística. Nomes: ${[...new Set(names)].join(', ')}.` : undefined
}

// src = de onde sai o som (o original, se existir); abs = onde ficam os arquivos auxiliares (ao lado do anexo)
async function transcribeAudio(abs: string, name: string, captureId?: string, model?: string, src = abs) {
  const seconds = await probeSeconds(src)
  model ??= defaultTranscribeModel(name, seconds)
  const diarize = isDiarizeModel(model)
  if (!diarize) return transcribeInChunks(abs, name, seconds, model, captureId, src)
  const prompt = diarize ? undefined : await vocabularyPrompt()
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vision-audio-'))
  const segs = planSegments(seconds, 300) // partes de 5 min: respostas mais rápidas e progresso visível
  try {
    const parts: { offset: number, segments: any[] }[] = []
    const plain: string[] = []
    for (const [i, seg] of segs.entries()) {
      if (captureId) setJobStep(captureId, `transcrevendo ${name} com ${model}${segs.length > 1 ? ` (parte ${i + 1}/${segs.length})` : ''}`)
      // cache por parte (por modelo): se uma parte posterior falhar, as já pagas não são refeitas
      const partCache = `${abs}.${model}.part${i}.json`
      let res: { text: string, segments?: any[] }
      try { res = JSON.parse(await fs.readFile(partCache, 'utf8')) } catch {
        const out = path.join(tmp, `part${i}.mp3`)
        await exec('ffmpeg', ['-v', 'error', '-y', '-ss', String(seg.start), '-t', String(seg.duration), '-i', src,
          '-ac', '1', '-ar', '16000', '-b:a', '32k', out])
        res = await aiTranscribe({ file: await fs.readFile(out), filename: `part${i}.mp3`, seconds: seg.duration, model, prompt, captureId })
        await fs.writeFile(partCache, JSON.stringify({ text: res.text, segments: res.segments }), 'utf8')
      }
      if (diarize && res.segments?.length) parts.push({ offset: seg.start, segments: res.segments })
      else plain.push(res.text)
    }
    const header = transcriptHeader({ model, minutes: Math.round(seconds / 60), diarize, at: new Date().toISOString() })
    const text = `${header}\n${parts.length ? mergeDiarized(parts) : plain.join('\n')}`
    for (let i = 0; i < segs.length; i++) await fs.rm(`${abs}.${model}.part${i}.json`, { force: true })
    return text
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
}

/** Transcrição em trechos de ~30s cortados nas pausas: dá tempo a cada trecho (para ouvir e corrigir)
 *  e permite marcar trechos suspeitos. Grava "<anexo>.segments.json" ao lado do texto. */
async function transcribeInChunks(abs: string, name: string, seconds: number, model: string, captureId?: string, src = abs) {
  const { stderr } = await exec('ffmpeg', ['-hide_banner', '-nostats', '-i', src, '-af', 'silencedetect=noise=-25dB:d=0.3', '-f', 'null', '-'], { maxBuffer: 32 * 1024 * 1024 })
  const chunks = planChunks(seconds, parseSilences(stderr))
  const prompt = await vocabularyPrompt()
  const names = (await listPeople()).flatMap(p => [p.name, ...p.aliases]).filter(Boolean)
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vision-audio-'))
  const segs: Segment[] = new Array(chunks.length)
  let done = 0
  try {
    const work = async (i: number) => {
      const c = chunks[i]
      const partCache = `${abs}.${model}.chunk${i}.json`
      let text: string
      try { text = JSON.parse(await fs.readFile(partCache, 'utf8')).text } catch {
        const out = path.join(tmp, `c${i}.mp3`)
        await exec('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.start), '-t', String(c.end - c.start), '-i', src, '-ac', '1', '-ar', '16000', '-b:a', '32k', out])
        text = (await aiTranscribe({ file: await fs.readFile(out), filename: `c${i}.mp3`, seconds: c.end - c.start, model, prompt, captureId })).text ?? ''
        await fs.writeFile(partCache, JSON.stringify({ text }), 'utf8')
      }
      segs[i] = { ...c, text: text.trim(), suspect: suspicions(text, { seconds: c.end - c.start, names }) }
      if (captureId) setJobStep(captureId, `transcrevendo ${name} com ${model} (${++done}/${chunks.length} trechos)`)
    }
    const queue = chunks.map((_, i) => i)
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await work(queue.shift()!) }))
    await fs.writeFile(abs + '.segments.json', JSON.stringify(segs, null, 1), 'utf8')
    for (let i = 0; i < chunks.length; i++) await fs.rm(`${abs}.${model}.chunk${i}.json`, { force: true })
    const header = transcriptHeader({ model, minutes: Math.round(seconds / 60), diarize: false, at: new Date().toISOString() })
    return `${header}\n${joinSegments(segs)}`
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
}

/** Aplica a correção humana de um trecho e regrava o texto derivado (mantém o cabeçalho). */
export async function correctSegment(rel: string, index: number, text: string | null) {
  const segs = await readSegments(rel)
  if (!segs?.[index]) throw new Error('trecho não encontrado')
  if (text == null || text.trim() === segs[index].text) { delete segs[index].corrected; delete segs[index].correctedAt }
  else { segs[index].corrected = text.trim(); segs[index].correctedAt = new Date().toISOString() }
  await fs.writeFile(resolveInVault(segmentsPath(rel)), JSON.stringify(segs, null, 1), 'utf8')
  const current = (await readDerived(rel)) ?? ''
  const header = current.startsWith('[') ? current.split('\n', 1)[0] : ''
  await fs.writeFile(resolveInVault(derivedPath(rel)), `${header}\n${joinSegments(segs)}`, 'utf8')
  scheduleCommit(`correção de transcrição: ${path.basename(rel)} trecho ${index + 1}`)
  return segs
}

/** Retorna o texto do anexo (do cache ou calculando). null = não se aplica (ex.: imagem vai direto para a IA). */
export async function deriveText(rel: string, captureId?: string): Promise<string | null> {
  const cached = await readDerived(rel)
  if (cached != null) return cached
  const name = path.basename(rel)
  const abs = resolveInVault(rel)
  const kind = documentKind(name)
  if (captureId && kind !== 'text' && kind !== 'image' && kind !== 'other') setJobStep(captureId, `lendo ${name}`)
  let text: string | null = null
  if (kind === 'text') text = (await fs.readFile(abs, 'utf8')).slice(0, 60_000)
  else if (kind === 'pdf') {
    const r = await pdfToText(await fs.readFile(abs))
    text = r.text ? `[PDF · ${r.pages} página(s)]\n${r.text}` : `[PDF · ${r.pages} página(s) · sem texto (provavelmente escaneado)]`
  }
  else if (kind === 'sheet') text = await sheetToText(await fs.readFile(abs))
  else if (kind === 'audio') {
    if (!aiEnabled()) return null
    // transcreve do original (qualidade máxima) quando ele ainda existe; senão, do Opus
    const orig = await findOriginal(rel)
    text = await transcribeAudio(abs, name, captureId, modelOverride.get(rel), orig ? resolveInVault(orig) : abs)
    modelOverride.delete(rel)
  }
  if (text == null || kind === 'text') return text // texto puro não precisa de cache
  await fs.writeFile(resolveInVault(derivedPath(rel)), text, 'utf8')
  scheduleCommit(`texto derivado: ${name}`)
  return text
}

/** Prepara uma retranscrição: arquiva a transcrição atual como versão e define o modelo da próxima. */
export async function prepareRetranscribe(rel: string, model: string) {
  const current = await readDerived(rel)
  if (current != null) {
    const { model: old, at } = parseTranscriptHeader(current)
    const dir = resolveInVault(versionsDir(rel))
    await fs.mkdir(dir, { recursive: true })
    const stamp = (at ?? new Date().toISOString()).replace(/[:.]/g, '-')
    await fs.writeFile(path.join(dir, `${stamp}_${old ?? 'desconhecido'}.txt`), current, 'utf8')
    await fs.rm(resolveInVault(derivedPath(rel)))
    await fs.rm(resolveInVault(segmentsPath(rel)), { force: true })
  }
  modelOverride.set(rel, model)
}

/** Transcrições anteriores do anexo (mais recente primeiro). */
export async function transcriptVersions(rel: string) {
  const dir = resolveInVault(versionsDir(rel))
  let files: string[] = []
  try { files = (await fs.readdir(dir)).filter(f => f.endsWith('.txt')).sort().reverse() } catch { return [] }
  return Promise.all(files.map(async (f) => {
    const text = await fs.readFile(path.join(dir, f), 'utf8')
    const { model, at } = parseTranscriptHeader(text)
    return { file: f, model: model ?? f.replace(/^.*_|\.txt$/g, ''), at, text }
  }))
}
