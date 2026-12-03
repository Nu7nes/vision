// Cliente de IA para APIs compatíveis com OpenAI, com orçamento e auditoria de TODAS as chamadas.
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { costOf, audioCostOf } from '../lib/pricing'
import { decideModel } from '../lib/budget'
import { transcriptionFields } from '../lib/transcription'

export type Stage = 'extract' | 'escalate' | 'transcribe' | 'embed' | 'chat' | 'wiki'

export function aiEnabled() {
  const c = useRuntimeConfig()
  return Boolean(c.aiApiKey || /localhost|ollama|127\.0\.0\.1|host\.docker\.internal/.test(c.aiBaseUrl))
}

export function stageModels() {
  const c = useRuntimeConfig()
  return {
    extract: c.aiModelExtract, strong: c.aiModelStrong, cheap: c.aiModelCheap,
    transcribe: c.aiModelTranscribe, diarize: c.aiModelDiarize, embed: c.aiModelEmbed,
    budget: Number(c.aiBudgetUsd) || 0, reasoningEffort: c.aiReasoningEffort,
  }
}

// ---------- auditoria ----------
export interface AuditRecord {
  id: string
  ts: string
  stage: Stage
  model: string
  requestedModel: string
  downgraded: boolean
  budgetNote?: string
  captureId?: string
  inputTokens?: number
  cachedTokens?: number
  outputTokens?: number
  reasoningTokens?: number
  audioSeconds?: number
  cost: number | null
  ms: number
  status: 'ok' | 'error' | 'blocked'
  error?: string
  rationale?: string   // como a IA justificou o que fez
  output?: unknown     // resposta estruturada (para inspeção)
}

const auditFile = (d = new Date()) => path.join(vaultDir(), 'audit', `${d.toISOString().slice(0, 7)}.jsonl`)

export async function insertAudit(r: AuditRecord) {
  await db().query(
    `insert into ai_calls (id, ts, stage, model, requested_model, downgraded, budget_note, capture_id, input_tokens, cached_tokens,
       output_tokens, reasoning_tokens, audio_seconds, cost, ms, status, error, rationale, output)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) on conflict (id) do nothing`,
    [r.id, r.ts, r.stage, r.model, r.requestedModel, r.downgraded, r.budgetNote ?? null, r.captureId ?? null,
      r.inputTokens ?? null, r.cachedTokens ?? null, r.outputTokens ?? null, r.reasoningTokens ?? null,
      r.audioSeconds ?? null, r.cost, r.ms, r.status, r.error ?? null, r.rationale ?? null,
      r.output === undefined ? null : JSON.stringify(r.output)])
}

async function audit(r: AuditRecord) {
  const f = auditFile(new Date(r.ts))
  await fs.mkdir(path.dirname(f), { recursive: true })
  await fs.appendFile(f, JSON.stringify(r) + '\n', 'utf8')
  await insertAudit(r)
  emit('ai.call', { id: r.id, stage: r.stage, model: r.model, status: r.status, cost: r.cost, captureId: r.captureId,
    downgraded: r.downgraded, note: r.budgetNote, error: r.error })
  if (r.downgraded) emit('budget.downgraded', { reason: r.budgetNote })
  scheduleCommit(`ia: ${r.stage} ${r.model} ${r.status}${r.cost != null ? ` US$${r.cost.toFixed(4)}` : ''}`)
}

/** Recarrega a auditoria dos arquivos .jsonl (o banco é descartável). */
export async function reindexAudit() {
  const dir = path.join(vaultDir(), 'audit')
  let files: string[] = []
  try { files = (await fs.readdir(dir)).filter(f => f.endsWith('.jsonl')) } catch { return 0 }
  let n = 0
  for (const f of files) {
    for (const line of (await fs.readFile(path.join(dir, f), 'utf8')).split('\n')) {
      if (!line.trim()) continue
      try { await insertAudit(JSON.parse(line)); n++ } catch (e: any) { console.error('[audit] linha inválida em', f, e.message) }
    }
  }
  return n
}

export async function monthSpent() {
  const { rows } = await db().query(
    `select coalesce(sum(cost), 0)::float as spent from ai_calls where ts >= date_trunc('month', now())`)
  return rows[0].spent as number
}

export class BudgetError extends Error {}

async function budgetGate(stage: Stage, requested: string, captureId?: string, rebaixavel = true) {
  const m = stageModels()
  const decision = decideModel({ spent: await monthSpent(), budget: m.budget, requested, cheap: rebaixavel ? m.cheap : undefined })
  if (!decision.allowed) {
    await audit({ id: randomUUID(), ts: new Date().toISOString(), stage, model: requested, requestedModel: requested,
      downgraded: false, budgetNote: decision.reason, captureId, cost: 0, ms: 0, status: 'blocked' })
    throw new BudgetError(decision.reason)
  }
  return decision
}

// ---------- chat com saída estruturada ----------
type Part = { type: 'text', text: string } | { type: 'image_url', image_url: { url: string, detail?: string } }
export interface Msg { role: 'system' | 'user' | 'assistant', content: string | Part[] }

export async function aiJson<T extends { rationale?: string }>(opts: {
  stage: Stage, model: string, captureId?: string, messages: Msg[], schemaName: string, schema: object, rebaixavel?: boolean
}): Promise<{ data: T, record: AuditRecord }> {
  const c = useRuntimeConfig()
  const decision = await budgetGate(opts.stage, opts.model, opts.captureId, opts.rebaixavel ?? true)
  const t0 = Date.now()
  const base: Omit<AuditRecord, 'ms' | 'status' | 'cost'> = {
    id: randomUUID(), ts: new Date().toISOString(), stage: opts.stage, model: decision.model, requestedModel: opts.model,
    downgraded: decision.downgraded, budgetNote: decision.reason, captureId: opts.captureId,
  }
  const body: Record<string, unknown> = {
    model: decision.model,
    messages: opts.messages,
    response_format: { type: 'json_schema', json_schema: { name: opts.schemaName, strict: true, schema: opts.schema } },
  }
  if (stageModels().reasoningEffort) body.reasoning_effort = stageModels().reasoningEffort
  const call = (b: Record<string, unknown>) => $fetch<any>(`${c.aiBaseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', headers: { Authorization: `Bearer ${c.aiApiKey}` }, body: b, timeout: 300_000,
  })
  try {
    let res: any
    try { res = await call(body) } catch (e: any) {
      // modelo sem suporte a reasoning_effort: tenta de novo sem
      if (body.reasoning_effort && /reasoning/i.test(JSON.stringify(e.data ?? ''))) { delete body.reasoning_effort; res = await call(body) }
      else throw e
    }
    const u = res.usage ?? {}
    const usage = { input: u.prompt_tokens ?? 0, cachedInput: u.prompt_tokens_details?.cached_tokens ?? 0, output: u.completion_tokens ?? 0 }
    const text: string = res.choices?.[0]?.message?.content ?? ''
    const data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as T
    const record: AuditRecord = {
      ...base, ms: Date.now() - t0, status: 'ok', cost: costOf(decision.model, usage),
      inputTokens: usage.input, cachedTokens: usage.cachedInput, outputTokens: usage.output,
      reasoningTokens: u.completion_tokens_details?.reasoning_tokens ?? undefined,
      rationale: data.rationale, output: data,
    }
    await audit(record)
    return { data, record }
  } catch (e: any) {
    const msg = e.data?.error?.message || e.message
    await audit({ ...base, ms: Date.now() - t0, status: 'error', cost: null, error: msg })
    throw new Error(msg)
  }
}

// ---------- embeddings ----------
export async function aiEmbed(texts: string[]): Promise<number[][]> {
  const c = useRuntimeConfig()
  const model = stageModels().embed
  const decision = await budgetGate('embed', model, undefined, false)
  const t0 = Date.now()
  const base = { id: randomUUID(), ts: new Date().toISOString(), stage: 'embed' as const, model, requestedModel: model,
    downgraded: false, budgetNote: decision.reason }
  try {
    const res = await $fetch<any>(`${c.aiBaseUrl.replace(/\/$/, '')}/embeddings`, {
      method: 'POST', headers: { Authorization: `Bearer ${c.aiApiKey}` }, body: { model, input: texts }, timeout: 120_000,
    })
    const input = res.usage?.prompt_tokens ?? 0
    await audit({ ...base, ms: Date.now() - t0, status: 'ok', cost: costOf(model, { input, cachedInput: 0, output: 0 }),
      inputTokens: input, output: { count: texts.length } })
    return res.data.sort((a: any, b: any) => a.index - b.index).map((d: any) => d.embedding)
  } catch (e: any) {
    const msg = e.data?.error?.message || e.message
    await audit({ ...base, ms: Date.now() - t0, status: 'error', cost: null, error: msg })
    throw new Error(msg)
  }
}

// ---------- transcrição ----------
export async function aiTranscribe(opts: { file: Buffer, filename: string, seconds: number, model: string, prompt?: string, captureId?: string }) {
  const c = useRuntimeConfig()
  const model = opts.model
  const decision = await budgetGate('transcribe', model, opts.captureId, false)
  const t0 = Date.now()
  const base = { id: randomUUID(), ts: new Date().toISOString(), stage: 'transcribe' as const, model, requestedModel: model,
    downgraded: false, captureId: opts.captureId, audioSeconds: opts.seconds, budgetNote: decision.reason }
  const fd = new FormData()
  fd.append('file', new Blob([opts.file]), opts.filename)
  for (const [k, v] of transcriptionFields(model, { prompt: opts.prompt })) fd.append(k, v)
  try {
    const res = await $fetch<any>(`${c.aiBaseUrl.replace(/\/$/, '')}/audio/transcriptions`, {
      method: 'POST', headers: { Authorization: `Bearer ${c.aiApiKey}` }, body: fd, timeout: 14 * 60_000,
    })
    await audit({ ...base, ms: Date.now() - t0, status: 'ok', cost: audioCostOf(model, opts.seconds),
      output: { chars: (res.text ?? '').length, segments: res.segments?.length } })
    return res as { text: string, segments?: { speaker: string, start: number, end: number, text: string }[] }
  } catch (e: any) {
    const msg = e.data?.error?.message || e.message
    await audit({ ...base, ms: Date.now() - t0, status: 'error', cost: null, error: msg })
    throw new Error(msg)
  }
}
