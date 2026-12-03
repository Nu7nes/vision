import { describe, it, expect } from 'vitest'
import { parseRange, mimeOf } from '../../server/lib/range'

describe('parseRange', () => {
  it('sem cabeçalho: arquivo inteiro', () => expect(parseRange(undefined, 1000)).toBeNull())
  it('intervalo fechado', () => expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 }))
  it('aberto até o fim', () => expect(parseRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 }))
  it('sufixo (últimos N bytes)', () => expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 }))
  it('fim além do tamanho é cortado', () => expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 }))
  it('início fora do arquivo: inválido', () => expect(parseRange('bytes=1000-', 1000)).toBe('invalid'))
  it('formato desconhecido: ignora (arquivo inteiro)', () => expect(parseRange('items=0-1', 1000)).toBeNull())
})

describe('mimeOf', () => {
  it('áudio/vídeo comuns', () => {
    expect(mimeOf('a.mp4')).toBe('video/mp4')
    expect(mimeOf('a.OPUS')).toBe('audio/ogg')
    expect(mimeOf('a.m4a')).toBe('audio/mp4')
    expect(mimeOf('a.mp3')).toBe('audio/mpeg')
  })
  it('desconhecido: binário', () => expect(mimeOf('a.xyz')).toBe('application/octet-stream'))
})
