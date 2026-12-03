import ExcelJS from 'exceljs'
import { extractText, getDocumentProxy } from 'unpdf'
import { isAudio } from './audio'

export type DocKind = 'pdf' | 'sheet' | 'text' | 'image' | 'audio' | 'other'

export function documentKind(name: string): DocKind {
  if (/\.pdf$/i.test(name)) return 'pdf'
  if (/\.(xlsx|xlsm)$/i.test(name)) return 'sheet'
  if (/\.(txt|md|csv|tsv|json|log|xml|sql|ts|js|php|py|html?|yml|yaml|ini|conf)$/i.test(name)) return 'text'
  if (/\.(png|jpe?g|gif|webp)$/i.test(name)) return 'image'
  if (isAudio(name)) return 'audio'
  return 'other'
}

export async function pdfToText(buf: Buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buf))
  const { totalPages, text } = await extractText(pdf, { mergePages: true })
  return { text: String(text).trim(), pages: totalPages }
}

const cellText = (v: ExcelJS.CellValue): string => {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue)
    if ('text' in v) return String(v.text)
    if ('richText' in v) return v.richText.map(r => r.text).join('')
  }
  return String(v)
}

/** Converte cada aba em tabela de texto (limita linhas para não estourar o contexto). */
export async function sheetToText(buf: Buffer, maxRows = 500) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as any)
  const out: string[] = []
  wb.eachSheet((ws) => {
    out.push(`## ${ws.name}`)
    let n = 0
    ws.eachRow((row) => {
      if (n++ >= maxRows) return
      const vals = (row.values as ExcelJS.CellValue[]).slice(1).map(cellText)
      out.push(vals.join(' | '))
    })
    if (n > maxRows) out.push(`… (${n - maxRows} linhas omitidas)`)
    out.push('')
  })
  return out.join('\n').trim()
}
