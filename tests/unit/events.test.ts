import { describe, it, expect, vi } from 'vitest'
import { createBus, formatSse } from '../../server/lib/events'

describe('event bus', () => {
  it('entrega eventos a todos os inscritos e permite cancelar', () => {
    const bus = createBus()
    const a = vi.fn()
    const b = vi.fn()
    const offA = bus.subscribe(a)
    bus.subscribe(b)
    bus.publish({ type: 'capture.created', id: 'x' })
    offA()
    bus.publish({ type: 'capture.created', id: 'y' })
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
    expect(b.mock.calls[1][0]).toMatchObject({ type: 'capture.created', id: 'y' })
  })

  it('carimba data/hora e um número de sequência', () => {
    const bus = createBus()
    const got: any[] = []
    bus.subscribe(e => got.push(e))
    bus.publish({ type: 'a' })
    bus.publish({ type: 'b' })
    expect(got[1].seq).toBe(got[0].seq + 1)
    expect(typeof got[0].at).toBe('string')
  })

  it('um inscrito com erro não derruba os outros', () => {
    const bus = createBus()
    const ok = vi.fn()
    bus.subscribe(() => { throw new Error('boom') })
    bus.subscribe(ok)
    bus.publish({ type: 'a' })
    expect(ok).toHaveBeenCalled()
  })
})

describe('histórico recente', () => {
  it('guarda os últimos N eventos, do mais antigo ao mais novo', () => {
    const bus = createBus({ keep: 3 })
    for (const t of ['a', 'b', 'c', 'd']) bus.publish({ type: t })
    expect(bus.recent().map(e => e.type)).toEqual(['b', 'c', 'd'])
  })

  it('permite pedir só o que veio depois de um seq (reconexão)', () => {
    const bus = createBus({ keep: 10 })
    for (const t of ['a', 'b', 'c']) bus.publish({ type: t })
    const after = bus.recent()[0].seq
    expect(bus.recent(after).map(e => e.type)).toEqual(['b', 'c'])
  })

  it('não guarda eventos efêmeros (ping, queue.changed)', () => {
    const bus = createBus({ keep: 10, ephemeral: ['queue.changed'] })
    bus.publish({ type: 'queue.changed' })
    bus.publish({ type: 'job.done' })
    expect(bus.recent().map(e => e.type)).toEqual(['job.done'])
  })
})

describe('formatSse', () => {
  it('formata no padrão Server-Sent Events', () => {
    expect(formatSse({ type: 'job.done', seq: 3, at: 't', id: 'x' }))
      .toBe('id: 3\nevent: job.done\ndata: {"type":"job.done","seq":3,"at":"t","id":"x"}\n\n')
  })
})
