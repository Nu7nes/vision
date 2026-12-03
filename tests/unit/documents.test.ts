import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { documentKind, sheetToText, pdfToText } from '../../server/lib/documents'

describe('documentKind', () => {
  it('classifica anexos', () => {
    expect(documentKind('a.pdf')).toBe('pdf')
    expect(documentKind('a.xlsx')).toBe('sheet')
    expect(documentKind('a.csv')).toBe('text')
    expect(documentKind('nfe_event.xml')).toBe('text')
    expect(documentKind('a.jpg')).toBe('image')
    expect(documentKind('a.opus')).toBe('audio')
    expect(documentKind('a.exe')).toBe('other')
  })
})

describe('sheetToText', () => {
  it('converte cada aba em tabela de texto', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Fretes')
    ws.addRow(['Região', 'Transportadora', 'Prazo'])
    ws.addRow(['Norte', 'Jadlog', 5])
    const buf = Buffer.from(await wb.xlsx.writeBuffer())
    const text = await sheetToText(buf)
    expect(text).toContain('## Fretes')
    expect(text).toContain('Região | Transportadora | Prazo')
    expect(text).toContain('Norte | Jadlog | 5')
  })
})

// PDF mínimo válido com o texto "Regra de frete Norte"
function tinyPdf(text: string) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  const stream = `BT /F1 12 Tf 10 50 Td (${text}) Tj ET`
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(pdf, 'latin1')
}

describe('pdfToText', () => {
  it('extrai texto de PDF digital', async () => {
    const { text, pages } = await pdfToText(tinyPdf('Regra de frete Norte'))
    expect(pages).toBe(1)
    expect(text).toContain('Regra de frete Norte')
  })
})
