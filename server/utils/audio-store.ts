// Guarda áudio em Opus 24 kbps (voz). O original vai para vault/.originals/ (fora do git; backup é do usuário).
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { compactPlan, originalMatch, OPUS_BITRATE } from '../lib/audio'

const exec = promisify(execFile)

async function probe(abs: string) {
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,bit_rate:stream=codec_type,codec_name,bit_rate', '-of', 'json', abs])
  const j = JSON.parse(stdout)
  const audio = j.streams?.find((s: any) => s.codec_type === 'audio')
  return {
    codec: audio?.codec_name as string | undefined,
    bitrate: Number(audio?.bit_rate ?? j.format?.bit_rate) || undefined,
    video: j.streams?.some((s: any) => s.codec_type === 'video' && !/^(mjpeg|png)$/.test(s.codec_name)), // capa de álbum não conta
    duration: Number(j.format?.duration) || 0,
  }
}

async function ensureIgnored() {
  const gi = resolveInVault('.gitignore')
  const cur = await fs.readFile(gi, 'utf8').catch(() => '')
  if (!/^\.originals\/?$/m.test(cur)) await fs.writeFile(gi, `${cur}${cur && !cur.endsWith('\n') ? '\n' : ''}.originals/\n`, 'utf8')
}

/** Caminho relativo do original guardado em .originals/ (se ainda existir no disco). */
export async function findOriginal(rel: string): Promise<string | null> {
  if (!/\.opus$/i.test(rel)) return null
  const files = await fs.readdir(resolveInVault(`.originals/${path.posix.dirname(rel)}`)).catch(() => [] as string[])
  return originalMatch(rel, files)
}

/** Converte (se valer a pena) e devolve o novo caminho relativo; em qualquer falha devolve o original intacto. */
export async function compactAudio(rel: string): Promise<string> {
  const abs = resolveInVault(rel)
  try {
    const info = await probe(abs)
    const plan = compactPlan(rel, info)
    if (!plan) return rel
    const target = resolveInVault(plan.target === rel ? rel.replace(/\.opus$/, '.c.opus') : plan.target)
    const tmp = `${target}.tmp.opus`
    await exec('ffmpeg', ['-v', 'error', '-y', '-i', abs, '-vn', '-ac', '1', '-c:a', 'libopus', '-b:a', OPUS_BITRATE, '-application', 'voip', tmp])
    // confere: decodifica e a duração bate (o "Ouvir trecho" depende dos tempos)
    const out = await probe(tmp)
    if (Math.abs(out.duration - info.duration) > 0.5) { await fs.rm(tmp, { force: true }); return rel }
    await ensureIgnored()
    const orig = resolveInVault(plan.original)
    await fs.mkdir(path.dirname(orig), { recursive: true })
    await fs.rename(abs, orig)
    await fs.rename(tmp, target)
    // arquivos derivados (transcrição, segmentos, caches) acompanham o novo nome
    const dir = path.dirname(abs)
    const base = path.basename(abs)
    for (const f of await fs.readdir(dir)) {
      if (f.startsWith(base + '.')) await fs.rename(path.join(dir, f), path.join(dir, path.basename(target) + f.slice(base.length)))
    }
    return path.relative(resolveInVault('.'), target).split(path.sep).join('/')
  } catch (e) {
    console.warn('[audio] não converti', rel, (e as Error).message)
    return rel
  }
}
