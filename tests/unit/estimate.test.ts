import { describe, it, expect } from 'vitest'
import { estimateCapture } from '../../server/lib/estimate'

const models = { extract: 'gpt-5.6-luna', transcribe: 'gpt-4o-mini-transcribe', diarize: 'gpt-4o-transcribe-diarize' }

describe('estimateCapture', () => {
  it('texto puro: só extração', () => {
    const e = estimateCapture({ chars: 4000, images: 0, audio: [] }, models)
    expect(e.lines.map(l => l.stage)).toEqual(['extract'])
    expect(e.total).toBeGreaterThan(0)
    expect(e.total).toBeLessThan(0.01)
  })

  it('áudio curto usa transcrição barata; gravação longa usa diarização', () => {
    const e = estimateCapture({ chars: 0, images: 0, audio: [{ name: 'PTT-1.opus', seconds: 60 }, { name: 'reuniao.m4a', seconds: 1800 }] }, models)
    const t = e.lines.filter(l => l.stage === 'transcribe')
    expect(t[0]).toMatchObject({ model: 'gpt-4o-mini-transcribe' })
    expect(t[0].cost).toBeCloseTo(0.003, 6)
    expect(t[1]).toMatchObject({ model: 'gpt-4o-transcribe-diarize' })
    expect(t[1].cost).toBeCloseTo(0.18, 6)
  })

  it('sem modelo de diarização configurado: tudo vai para o modelo de transcrição', () => {
    const e = estimateCapture({ chars: 0, images: 0, audio: [{ name: 'reuniao.m4a', seconds: 600 }] },
      { extract: 'gpt-5.6-luna', transcribe: 'gpt-transcribe', diarize: '' })
    const t = e.lines.find(l => l.stage === 'transcribe')!
    expect(t.model).toBe('gpt-transcribe')
    expect(t.detail).not.toContain('falantes')
    expect(t.cost).toBeCloseTo(0.045, 6)
  })

  it('transcrição aumenta o texto a extrair (~150 palavras/min)', () => {
    const semAudio = estimateCapture({ chars: 100, images: 0, audio: [] }, models).lines.find(l => l.stage === 'extract')!.cost
    const comAudio = estimateCapture({ chars: 100, images: 0, audio: [{ name: 'a.mp3', seconds: 600 }] }, models).lines.find(l => l.stage === 'extract')!.cost
    expect(comAudio).toBeGreaterThan(semAudio)
  })

  it('limita imagens a 8 por captura', () => {
    const a = estimateCapture({ chars: 0, images: 8, audio: [] }, models).total
    const b = estimateCapture({ chars: 0, images: 30, audio: [] }, models).total
    expect(b).toBeCloseTo(a, 8)
  })

  it('sem nada para processar: total zero', () => {
    expect(estimateCapture({ chars: 0, images: 0, audio: [], skipExtract: true }, models).total).toBe(0)
  })
})
