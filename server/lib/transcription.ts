// Modelos de transcrição e os parâmetros que cada um aceita
// (fonte: developers.openai.com/api/docs/guides/speech-to-text, consultado em 2026-12-01).

export interface TranscribeModel {
  id: string
  label: string
  perMinute: number
  diarize?: boolean          // identifica falantes
  deprecated?: string        // data de desligamento anunciada
  note: string
}

export const TRANSCRIBE_MODELS: TranscribeModel[] = [
  { id: 'gpt-transcribe', label: 'GPT Transcribe', perMinute: 0.0045, note: 'Recomendado pela OpenAI; aceita dicas de idioma/vocabulário. Não identifica falantes.' },
  { id: 'gpt-4o-transcribe', label: 'GPT-4o Transcribe', perMinute: 0.006, deprecated: '2027-02-26', note: 'Boa qualidade; aceita dicas de vocabulário.' },
  { id: 'gpt-4o-mini-transcribe', label: 'GPT-4o mini Transcribe', perMinute: 0.003, deprecated: '2027-02-26', note: 'Mais barato; bom para notas de voz curtas.' },
  { id: 'gpt-4o-transcribe-diarize', label: 'GPT-4o Diarize', perMinute: 0.006, diarize: true, deprecated: '2027-02-26', note: 'Identifica falantes (A, B…), mas não aceita dicas e é lento.' },
]

export const isDiarizeModel = (model: string) => TRANSCRIBE_MODELS.find(m => m.id === model)?.diarize === true

/** Campos do multipart para /audio/transcriptions conforme o modelo (sem o arquivo). */
export function transcriptionFields(model: string, opts: { prompt?: string } = {}): [string, string][] {
  const f: [string, string][] = [['model', model]]
  if (isDiarizeModel(model)) {
    // diarize: sem prompt; chunking obrigatório para áudios > 30s
    f.push(['response_format', 'diarized_json'], ['chunking_strategy', 'auto'], ['language', 'pt'])
    return f
  }
  f.push(['response_format', 'json'])
  if (model === 'gpt-transcribe') f.push(['languages[]', 'pt']) // substitui "language"; não enviar os dois
  else f.push(['language', 'pt'])
  if (opts.prompt?.trim()) f.push(['prompt', opts.prompt.trim()])
  return f
}

export function transcriptHeader(o: { model: string, minutes: number, diarize: boolean, at: string }) {
  return `[transcrição automática · ${o.minutes} min · modelo ${o.model} · ${o.at}${o.diarize ? ' · falantes identificados por letra (A, B…), rótulos podem mudar a cada 5 min' : ''}]`
}

export function parseTranscriptHeader(text: string) {
  const first = text.split('\n', 1)[0]
  const m = first.match(/modelo ([\w.-]+) · (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/)
  return { model: m?.[1] ?? null, at: m?.[2] ?? null }
}
