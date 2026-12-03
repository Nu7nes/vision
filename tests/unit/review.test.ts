import { describe, it, expect } from 'vitest'
import { parseSilences, planChunks, suspicions, reviewPolicy, joinSegments } from '../../server/lib/review'

describe('parseSilences (saída do ffmpeg silencedetect)', () => {
  it('lê pares início/fim', () => {
    const log = `[silencedetect @ 0x1] silence_start: 12.5
[silencedetect @ 0x1] silence_end: 13.4 | silence_duration: 0.9
[silencedetect @ 0x1] silence_start: 40.02
[silencedetect @ 0x1] silence_end: 41 | silence_duration: 0.98`
    expect(parseSilences(log)).toEqual([{ start: 12.5, end: 13.4 }, { start: 40.02, end: 41 }])
  })
  it('silêncio aberto no fim é ignorado', () => {
    expect(parseSilences('silence_start: 5\nsilence_end: 6\nsilence_start: 9')).toEqual([{ start: 5, end: 6 }])
  })
})

describe('planChunks', () => {
  it('áudio curto: um trecho só', () => {
    expect(planChunks(20, [])).toEqual([{ start: 0, end: 20 }])
  })
  it('corta no meio da pausa mais próxima de ~30s', () => {
    const c = planChunks(70, [{ start: 10, end: 11 }, { start: 28, end: 29 }, { start: 55, end: 56 }])
    expect(c[0]).toEqual({ start: 0, end: 28.5 })
    expect(c[1].start).toBe(28.5)
    expect(c.at(-1)!.end).toBe(70)
  })
  it('sem pausas: corta à força no máximo (45s)', () => {
    const c = planChunks(100, [])
    expect(c.map(x => x.end)).toEqual([45, 90, 100])
  })
  it('não deixa trecho final minúsculo', () => {
    const c = planChunks(62, [{ start: 29, end: 30 }])
    expect(c.every(x => x.end - x.start >= 5)).toBe(true)
  })
  it('trechos são contíguos e cobrem tudo', () => {
    const c = planChunks(300, [{ start: 33, end: 34 }, { start: 61, end: 62.2 }, { start: 150, end: 151 }])
    expect(c[0].start).toBe(0)
    expect(c.at(-1)!.end).toBe(300)
    for (let i = 1; i < c.length; i++) expect(c[i].start).toBe(c[i - 1].end)
    expect(c.every(x => x.end - x.start <= 45)).toBe(true)
  })
})

describe('suspicions', () => {
  const ok = 'Então, a caixa máster vai direto pra expedição, a CR precisa pistolar antes de liberar.'
  it('texto normal em português: nada suspeito', () => {
    expect(suspicions(ok, { seconds: 6 })).toEqual([])
  })
  it('trecho em inglês', () => {
    expect(suspicions('So I think that we should go with the other one, you know what I mean', { seconds: 5 }))
      .toContainEqual(expect.objectContaining({ code: 'idioma' }))
  })
  it('repetição em laço (alucinação típica)', () => {
    expect(suspicions('obrigado obrigado obrigado obrigado obrigado obrigado', { seconds: 10 }))
      .toContainEqual(expect.objectContaining({ code: 'repeticao' }))
  })
  it('texto vazio ou curto demais para o tempo de fala', () => {
    expect(suspicions('é', { seconds: 30 })).toContainEqual(expect.objectContaining({ code: 'pouco-texto' }))
  })
  it('nome parecido com pessoa cadastrada mas grafado errado', () => {
    const s = suspicions('aí o Robsom falou que não', { seconds: 3, names: ['Robson Silva', 'Bruno Nunes'] })
    expect(s).toContainEqual(expect.objectContaining({ code: 'nome', detail: expect.stringContaining('Robson') }))
  })
  it('nome certo não é suspeito', () => {
    expect(suspicions('aí o Robson falou que não', { seconds: 3, names: ['Robson Silva'] })).toEqual([])
  })
})

describe('reviewPolicy (regra dos 30%)', () => {
  const seg = (start: number, end: number, sus = false) => ({ start, end, suspect: sus ? [{ code: 'idioma', detail: '' }] : [] })
  it('nada suspeito: sem revisão', () => {
    expect(reviewPolicy([seg(0, 30), seg(30, 60)]).mode).toBe('none')
  })
  it('poucos trechos suspeitos: oferece revisão', () => {
    const p = reviewPolicy([seg(0, 30, true), seg(30, 60), seg(60, 90), seg(90, 120), seg(120, 150)])
    expect(p).toMatchObject({ mode: 'review', suspectRatio: 0.2 })
  })
  it('áudio > 2 min com mais de 30% suspeito: sugere retranscrever', () => {
    const p = reviewPolicy([seg(0, 30, true), seg(30, 60, true), seg(60, 90), seg(90, 150)])
    expect(p.mode).toBe('retranscribe')
  })
  it('áudio curto (≤ 2 min) sempre permite revisão manual', () => {
    expect(reviewPolicy([seg(0, 30, true), seg(30, 60, true), seg(60, 90)]).mode).toBe('review')
  })
  it('trechos já corrigidos não contam como suspeitos', () => {
    const s = { ...seg(0, 100, true), corrected: 'texto revisado' }
    expect(reviewPolicy([s, seg(100, 150)]).mode).toBe('none')
  })
})

describe('joinSegments', () => {
  it('usa a correção humana quando houver (texto corrido, sem marcas, para as citações baterem)', () => {
    const t = joinSegments([{ start: 0, end: 30, text: 'a' }, { start: 30, end: 65, text: 'errado', corrected: 'certo' }])
    expect(t).toBe('a\ncerto')
  })
})
