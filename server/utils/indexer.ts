import type { Entry } from './vault'

export async function indexEntry(e: Entry, hash: string) {
  const client = await db().connect()
  try {
    await client.query('begin')
    await client.query(
      `insert into documents (id, path, type, title, source, tags, created_at, body, hash)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       on conflict (id) do update set path=$2, type=$3, title=$4, source=$5, tags=$6, created_at=$7, body=$8, hash=$9`,
      [e.id, e.path, e.type, e.title ?? null, e.source ?? null, e.tags, e.created, e.body, hash],
    )
    const wa: string[] = e.extra?.whatsapp?.messages ?? []
    if (wa.length) {
      await client.query('delete from wa_messages where document_id = $1', [e.id])
      await client.query(
        `insert into wa_messages (hash, document_id) select unnest($1::text[]), $2 on conflict (hash) do nothing`, [wa, e.id])
    }
    if (e.type === 'extraction') {
      await client.query('delete from items where document_id = $1', [e.id])
      const items: any[] = e.extra?.items ?? []
      for (const it of items) {
        await client.query(
          `insert into items (id, document_id, capture_id, kind, statement, quote, confidence, reasoning, status, topics, created_at, category, relevance)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [it.id, e.id, e.extra?.capture ?? e.id, it.kind, it.statement, it.quote || null, it.confidence ?? null,
            it.reasoning || null, it.status ?? 'auto', e.extra?.topics ?? [], e.created, it.category ?? null, it.relevance ?? null],
        )
      }
    }
    await client.query('commit')
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

/** Sincroniza o índice com os arquivos: só reprocessa o que mudou (por hash). */
export async function reindexAll() {
  const t0 = Date.now()
  const files = await walkMarkdown()
  const { rows } = await db().query<{ id: string, hash: string }>('select id, hash from documents')
  const known = new Map(rows.map(r => [r.id, r.hash]))
  const seen = new Set<string>()
  let changed = 0
  for (const rel of files) {
    try {
      const { entry, raw } = await readEntry(rel)
      if (seen.has(entry.id)) { console.warn(`[index] id duplicado ignorado: ${entry.id} (${rel})`); continue }
      seen.add(entry.id)
      const h = sha(raw)
      if (known.get(entry.id) !== h) { await indexEntry(entry, h); changed++ }
    } catch (e: any) {
      console.error(`[index] falha em ${rel}:`, e.message)
    }
  }
  const removed = [...known.keys()].filter(id => !seen.has(id))
  if (removed.length) await db().query('delete from documents where id = any($1)', [removed])
  const result = { files: files.length, changed, removed: removed.length, ms: Date.now() - t0 }
  console.log('[index]', result)
  return result
}

/** Grava a entrada no vault, indexa e agenda commit. */
export async function saveEntry(e: Entry, commitMsg: string) {
  const raw = await writeEntry(e)
  await indexEntry(e, sha(raw))
  scheduleCommit(commitMsg)
}
