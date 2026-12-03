// Correções do usuário: viram fatos confirmados, podem entrar no glossário (vale para toda a IA)
// e disparam a reavaliação dos itens afetados (a IA propõe; o usuário decide).

export interface GlossaryTerm { id: string, term: string, meaning: string, created: string, fromItem?: string }

/** Bloco enviado à IA em extração, wiki e perguntas. */
export function glossaryPrompt(terms: GlossaryTerm[]) {
  if (!terms.length) return ''
  return [
    'GLOSSÁRIO DA BASE (definido pelo usuário; tem prioridade sobre qualquer interpretação sua — nunca contradiga):',
    ...terms.map(t => `- ${t.term}: ${t.meaning}`),
  ].join('\n')
}

export function correctionItem(o: { id: string, text: string, corrects: string, category?: string }) {
  return {
    id: `${o.id}.1`, kind: 'fact', statement: o.text.trim(), quote: '', status: 'confirmed',
    category: o.category ?? 'contexto', relevance: 'relevante', corrects: o.corrects, source: 'user',
  }
}

const STOP = new Set(['A', 'O', 'E', 'É', 'OU', 'DE', 'DO', 'DA', 'NO', 'NA'])
/** Termos que identificam o assunto: identificadores técnicos (com _ . / -), siglas e trechos entre aspas. */
export function searchTerms(text: string, term?: string) {
  const out = new Set<string>()
  if (term?.trim()) out.add(term.trim())
  for (const m of text.matchAll(/"([^"]{2,60})"|“([^”]{2,60})”/g)) out.add((m[1] ?? m[2]).trim())
  for (const m of text.matchAll(/\b[\w.-]*[_./][\w./-]*\w\b|\b[\w]+_\b/g)) if (m[0].length >= 3) out.add(m[0])
  for (const m of text.matchAll(/\b[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{2,10}\b/g)) if (!STOP.has(m[0])) out.add(m[0])
  return [...out]
}
export const likePatterns = (terms: string[]) => terms.map(t => `%${t.replace(/[\\%_]/g, c => '\\' + c)}%`)

export interface Proposal { itemId: string, action: 'keep' | 'rewrite' | 'reject', statement?: string, reason: string, decided?: 'applied' | 'ignored' }

export function applyProposal<T extends { statement: string, status?: string }>(item: T, p: Proposal, correctionId: string) {
  if (p.action === 'keep') return item
  if (p.action === 'reject') return { ...item, status: 'rejected', correctedBy: correctionId, rejectReason: p.reason }
  return { ...item, statement: p.statement!.trim(), previousStatement: item.statement, correctedBy: correctionId, status: 'confirmed' }
}

export const REVIEW_SYSTEM = `Você mantém coerente a base de conhecimento de um desenvolvedor que assumiu a logística de uma empresa de varejo.
O usuário CORRIGIU uma informação. A correção dele é verdade e tem prioridade absoluta.
Você recebe a correção (e o glossário) e uma lista de itens da base que podem ter sido afetados.
Para CADA item, decida:
- "keep": o item não contradiz a correção (ou não tem relação). Não mexa à toa.
- "rewrite": o item está errado ou incompleto por causa do mesmo engano; reescreva só o necessário, mantendo o resto do conteúdo, em português, no mesmo estilo curto.
- "reject": o item só existe por causa do engano e não sobra informação útil.
reason: 1 frase explicando a decisão.`

export const REVIEW_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['proposals'],
  properties: {
    proposals: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['itemId', 'action', 'statement', 'reason'],
      properties: { itemId: { type: 'string' }, action: { type: 'string', enum: ['keep', 'rewrite', 'reject'] }, statement: { type: 'string' }, reason: { type: 'string' } } } },
  },
}
