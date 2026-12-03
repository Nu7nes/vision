import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const exec = promisify(execFile)
const git = (...args: string[]) => exec('git', args, { cwd: vaultDir(), maxBuffer: 10 * 1024 * 1024 })

export async function gitInit() {
  const root = vaultDir()
  await fs.mkdir(root, { recursive: true })
  const remote = useRuntimeConfig().gitRemote
  try { await fs.access(path.join(root, '.git')) } catch {
    await git('init', '-b', 'main')
    await fs.writeFile(path.join(root, 'README.md'),
      '# Vision vault\n\nFonte da verdade do Vision. Cada arquivo .md é uma entrada; `attachments/` guarda os anexos.\n')
  }
  await git('config', 'user.name', 'vision')
  await git('config', 'user.email', 'vision@localhost')
  if (remote) {
    const { stdout } = await git('remote')
    if (stdout.split('\n').includes('origin')) await git('remote', 'set-url', 'origin', remote)
    else await git('remote', 'add', 'origin', remote)
  }
  await flush('vision: inicialização')
}

// Commits agrupados: várias capturas em sequência viram um commit só.
let timer: NodeJS.Timeout | null = null
const pending: string[] = []
let chain: Promise<void> = Promise.resolve()

export function scheduleCommit(msg: string) {
  pending.push(msg)
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    const msgs = pending.splice(0)
    chain = chain.then(() => flush(msgs.length === 1 ? msgs[0] : `vision: ${msgs.length} alterações\n\n${msgs.join('\n')}`))
  }, 3000)
}

async function flush(message: string) {
  try {
    await git('add', '-A')
    const { stdout } = await git('status', '--porcelain')
    if (stdout.trim()) await git('commit', '-m', message)
    if (useRuntimeConfig().gitRemote) {
      await git('push', '-u', 'origin', 'main')
        .catch((e: any) => console.error('[git] push falhou (tenta de novo no próximo commit):', e.stderr || e.message))
    }
  } catch (e: any) {
    console.error('[git] erro:', e.stderr || e.message)
  }
}
