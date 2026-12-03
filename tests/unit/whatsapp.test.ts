import { describe, it, expect } from 'vitest'
import { parseChat, isNoise, chunkByDay, renderChunk, chatNameFromFile, isBlockedFile } from '../../server/lib/whatsapp'

const ANDROID = [
  '17/12/2024 10:41 - As mensagens e ligações são protegidas com a criptografia de ponta a ponta.',
  '18/06/2025 09:56 - Ana Souza: ‎IMG-20250618-WA0032.jpg (arquivo anexado)',
  '18/06/2025 09:57 - Ana Souza: Bom dia! O filtro de data',
  'da tela de inventário não funciona',
  '',
  'pode ver?',
  '18/06/2025 10:02 - Bruno: <Mídia oculta>',
  '18/06/2025 10:03 - Bruno: Mensagem apagada',
  '18/06/2025 10:04 - Bruno: vejo sim <Mensagem editada>',
  '19/06/2025 08:00 - Ana Souza: ‎STK-20250122-WA0000.webp (arquivo anexado)',
  '19/06/2025 08:01 - Ana Souza: ‎DOC-1.env (arquivo anexado)',
  '19/06/2025 08:02 - Ana Souza: ‎Alteração na tela.pdf (arquivo anexado)',
  'Alteração na tela.pdf',
  '19/06/2025 08:03 - Ana Souza: hora: 10:30 - não confundir com cabeçalho',
].join('\r\n')

const IOS = [
  '[18/06/2025, 09:56:12] Ana Souza: ‎<anexado: 00000012-PHOTO-2025-06-18-09-56-12.jpg>',
  '[18/06/2025, 09:57:01] Ana Souza: texto do iphone',
].join('\n')

describe('parseChat', () => {
  const msgs = parseChat(ANDROID)

  it('reconhece cabeçalhos Android, com e sem autor', () => {
    expect(msgs[0].author).toBeNull()
    expect(msgs[1].author).toBe('Ana Souza')
    expect(msgs[1].ts).toEqual(new Date(2025, 5, 18, 9, 56, 0))
  })

  it('junta linhas de continuação na mensagem anterior', () => {
    expect(msgs[2].text).toBe('Bom dia! O filtro de data\nda tela de inventário não funciona\n\npode ver?')
  })

  it('extrai anexos e remove caracteres invisíveis', () => {
    expect(msgs[1].attachment).toBe('IMG-20250618-WA0032.jpg')
    expect(msgs[1].text).toBe('')
  })

  it('remove a legenda que repete o nome do arquivo', () => {
    const pdf = msgs.find(m => m.attachment === 'Alteração na tela.pdf')!
    expect(pdf.text).toBe('')
  })

  it('remove marcador de mensagem editada', () => {
    expect(msgs.find(m => m.text.startsWith('vejo sim'))!.text).toBe('vejo sim')
  })

  it('não confunde texto com horário no meio da mensagem', () => {
    expect(msgs.at(-1)!.text).toBe('hora: 10:30 - não confundir com cabeçalho')
  })

  it('reconhece formato iOS com segundos e anexo', () => {
    const ios = parseChat(IOS)
    expect(ios).toHaveLength(2)
    expect(ios[0].ts).toEqual(new Date(2025, 5, 18, 9, 56, 12))
    expect(ios[0].attachment).toBe('00000012-PHOTO-2025-06-18-09-56-12.jpg')
    expect(ios[1].text).toBe('texto do iphone')
  })

  it('gera hash estável e único por mensagem', () => {
    const again = parseChat(ANDROID)
    expect(again.map(m => m.hash)).toEqual(msgs.map(m => m.hash))
    expect(new Set(msgs.map(m => m.hash)).size).toBe(msgs.length)
  })
})

describe('isNoise', () => {
  const msgs = parseChat(ANDROID)
  it('descarta sistema, mídia oculta, apagadas e figurinhas', () => {
    const kept = msgs.filter(m => !isNoise(m)).map(m => m.attachment ?? m.text)
    expect(kept).not.toContain('<Mídia oculta>')
    expect(kept).not.toContain('Mensagem apagada')
    expect(kept).not.toContain('STK-20250122-WA0000.webp')
    expect(kept.some(t => t.includes('criptografia'))).toBe(false)
    expect(kept).toContain('IMG-20250618-WA0032.jpg')
  })
})

describe('chunkByDay', () => {
  it('separa por dia e quebra dias muito longos', () => {
    const msgs = parseChat(ANDROID).filter(m => !isNoise(m))
    const chunks = chunkByDay(msgs)
    expect(chunks).toHaveLength(2)
    expect(chunkByDay(msgs, 50).length).toBeGreaterThan(2)
  })
})

describe('renderChunk', () => {
  it('renderiza horário, autor, anexo e texto', () => {
    const msgs = parseChat(ANDROID).filter(m => !isNoise(m)).slice(0, 2)
    const out = renderChunk(msgs, new Map([['IMG-20250618-WA0032.jpg', '[imagem: tela de inventário]']]))
    expect(out.split('\n')[0]).toBe('[09:56] Ana Souza: [imagem: tela de inventário]')
    expect(out).toContain('[09:57] Ana Souza: Bom dia!')
  })
})

describe('helpers', () => {
  it('extrai nome da conversa do arquivo', () => {
    expect(chatNameFromFile('Conversa do WhatsApp com Ana Souza (Loja).txt')).toBe('Ana Souza (Loja)')
    expect(chatNameFromFile('WhatsApp Chat - Logística CD.zip')).toBe('Logística CD')
    expect(chatNameFromFile('_chat.txt')).toBe('WhatsApp')
  })
  it('bloqueia arquivos sensíveis e figurinhas', () => {
    expect(isBlockedFile('DOC-1.env')).toBe(true)
    expect(isBlockedFile('cert.pem')).toBe(true)
    expect(isBlockedFile('STK-20250122-WA0000.webp')).toBe(true)
    expect(isBlockedFile('IMG-1.jpg')).toBe(false)
  })
})
