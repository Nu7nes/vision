import { describe, it, expect } from 'vitest'
import { transcriptionFields, TRANSCRIBE_MODELS, transcriptHeader, parseTranscriptHeader } from '../../server/lib/transcription'

const fields = (model: string, prompt?: string) => Object.fromEntries(transcriptionFields(model, { prompt }).map(([k, v]) => [k, v]))

describe('transcriptionFields', () => {
  it('diarize: diarized_json + chunking, sem prompt (não suportado)', () => {
    const f = fields('gpt-4o-transcribe-diarize', 'Robson, Jadlog')
    expect(f.response_format).toBe('diarized_json')
    expect(f.chunking_strategy).toBe('auto')
    expect(f.prompt).toBeUndefined()
  })

  it('gpt-transcribe: usa languages[] (não language) e aceita prompt', () => {
    const entries = transcriptionFields('gpt-transcribe', { prompt: 'Robson, Jadlog' })
    expect(entries).toContainEqual(['languages[]', 'pt'])
    expect(entries.some(([k]) => k === 'language')).toBe(false)
    expect(Object.fromEntries(entries).prompt).toBe('Robson, Jadlog')
  })

  it('gpt-4o-transcribe / mini: json + language=pt + prompt', () => {
    for (const m of ['gpt-4o-transcribe', 'gpt-4o-mini-transcribe']) {
      const f = fields(m, 'x')
      expect(f).toMatchObject({ response_format: 'json', language: 'pt', prompt: 'x' })
    }
  })

  it('omite prompt vazio', () => {
    expect(fields('gpt-transcribe').prompt).toBeUndefined()
  })
})

describe('TRANSCRIBE_MODELS', () => {
  it('marca modelos descontinuados e quais identificam falantes', () => {
    const byId = Object.fromEntries(TRANSCRIBE_MODELS.map(m => [m.id, m]))
    expect(byId['gpt-transcribe'].deprecated).toBeFalsy()
    expect(byId['gpt-4o-transcribe-diarize']).toMatchObject({ deprecated: '2027-02-26', diarize: true })
  })
})

describe('cabeçalho da transcrição', () => {
  it('registra modelo e data e é lido de volta', () => {
    const h = transcriptHeader({ model: 'gpt-transcribe', minutes: 11, diarize: false, at: '2026-12-01T20:00:00.000Z' })
    expect(parseTranscriptHeader(`${h}\nolá`)).toEqual({ model: 'gpt-transcribe', at: '2026-12-01T20:00:00.000Z' })
  })
  it('transcrição antiga sem modelo no cabeçalho', () => {
    expect(parseTranscriptHeader('[transcrição automática · 11 min]\nolá')).toEqual({ model: null, at: null })
  })
})
