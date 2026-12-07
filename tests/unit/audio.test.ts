import { describe, it, expect } from 'vitest'
import { isAudio, planSegments, mergeDiarized } from '../../server/lib/audio'

describe('isAudio', () => {
  it('reconhece formatos comuns', () => {
    for (const f of ['a.mp3', 'a.M4A', 'a.wav', 'a.ogg', 'a.opus', 'a.webm', 'a.aac', 'a.flac', 'a.mp4', 'PTT-1.opus'])
      expect(isAudio(f), f).toBe(true)
    expect(isAudio('a.pdf')).toBe(false)
  })
})

describe('planSegments', () => {
  it('não divide áudio curto', () => {
    expect(planSegments(300, 600)).toEqual([{ start: 0, duration: 300 }])
  })
  it('divide em partes de no máximo N segundos cobrindo tudo', () => {
    const segs = planSegments(1500, 600)
    expect(segs).toEqual([{ start: 0, duration: 600 }, { start: 600, duration: 600 }, { start: 1200, duration: 300 }])
  })
})

describe('mergeDiarized', () => {
  it('junta falas consecutivas do mesmo falante e ajusta o tempo de cada parte', () => {
    const out = mergeDiarized([
      { offset: 0, segments: [{ speaker: 'A', start: 0, end: 2, text: 'Oi' }, { speaker: 'A', start: 2, end: 4, text: 'tudo bem?' }, { speaker: 'B', start: 4, end: 6, text: 'Tudo.' }] },
      { offset: 600, segments: [{ speaker: 'B', start: 1, end: 3, text: 'Continuando' }] },
    ])
    expect(out).toBe('[00:00] A: Oi tudo bem?\n[00:04] B: Tudo.\n[10:01] B: Continuando')
  })
})

import { compactPlan } from '../../server/lib/audio'
describe('compactPlan (guardar áudio em Opus)', () => {
  it('converte AAC/MP3 de taxa alta para .opus com mesmo nome-base', () => {
    expect(compactPlan('attachments/2026/12/x/Audio 1.mp4', { codec: 'aac', bitrate: 128000 }))
      .toEqual({ target: 'attachments/2026/12/x/Audio 1.opus', original: '.originals/attachments/2026/12/x/Audio 1.mp4' })
  })
  it('não mexe em Opus já leve (áudio do WhatsApp)', () => {
    expect(compactPlan('a/PTT.opus', { codec: 'opus', bitrate: 19000 })).toBeNull()
  })
  it('reconverte Opus pesado', () => {
    expect(compactPlan('a/x.ogg', { codec: 'opus', bitrate: 96000 })?.target).toBe('a/x.opus')
  })
  it('não mexe em arquivo que não é áudio nem em áudio já pequeno de outro codec', () => {
    expect(compactPlan('a/x.pdf', { codec: 'aac', bitrate: 128000 })).toBeNull()
    expect(compactPlan('a/x.m4a', { codec: 'aac', bitrate: 24000 })).toBeNull()
  })
  it('vídeo (mp4 com vídeo) fica como está', () => {
    expect(compactPlan('a/x.mp4', { codec: 'aac', bitrate: 128000, video: true })).toBeNull()
  })
})

import { originalMatch } from '../../server/lib/audio'
describe('originalMatch (achar o original de um .opus)', () => {
  it('casa pelo nome-base, qualquer extensão', () => {
    expect(originalMatch('attachments/x/Audio 1.opus', ['Audio 10.m4a', 'Audio 1.mp4'])).toBe('.originals/attachments/x/Audio 1.mp4')
  })
  it('opus reconvertido (.c.opus) volta para o .opus original', () => {
    expect(originalMatch('attachments/x/a.c.opus', ['a.opus'])).toBe('.originals/attachments/x/a.opus')
  })
  it('sem original: null', () => {
    expect(originalMatch('attachments/x/a.opus', ['b.mp3'])).toBeNull()
    expect(originalMatch('attachments/x/a.mp3', ['a.wav'])).toBeNull() // só comprimidos têm original
  })
})
