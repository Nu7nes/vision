// Perguntar à base: recuperação híbrida (semântica + texto) e regras da resposta.

/** Junta rankings diferentes (Reciprocal Rank Fusion): quem aparece bem em vários sobe. */
export function fuseRankings(lists: string[][], k = 60, limit = 40): string[] {
  const score = new Map<string, number>()
  for (const list of lists) list.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1)))
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id)
}

/** Texto que representa um item para o embedding. */
export const itemText = (i: { statement: string, quote?: string | null, category?: string | null }) =>
  [i.category && `[${i.category}]`, i.statement, i.quote && `"${i.quote}"`].filter(Boolean).join(' ')

export const toVector = (v: number[]) => `[${v.join(',')}]`

export const ASK_SYSTEM = `Você responde perguntas sobre a base de conhecimento pessoal de um desenvolvedor que está assumindo o setor de logística de uma empresa de varejo.
Recebe a pergunta e itens de conhecimento (fatos, inferências, perguntas em aberto) extraídos das conversas e documentos dele, cada um com ID.

REGRAS (inegociáveis):
- Responda ESTRITAMENTE com base nos itens. Não use conhecimento geral, não complete lacunas, não suponha.
- Toda frase da resposta termina com a citação [^ID] dos itens que a sustentam. Nunca invente IDs.
- Se os itens não respondem à pergunta, found=false e answer explica em 1-2 frases que não há nada sobre isso na base (pode mencionar o que existe de mais próximo, citando).
- Se respondem só em parte, found=true, responda o que dá e diga claramente o que ficou sem resposta.
- Inferências: deixe claro que é interpretação ("aparentemente"). Perguntas em aberto relacionadas: mencione como pendência.
- Português, direto, em Markdown curto (parágrafos e listas; sem títulos). Use o nome principal das pessoas.
- rationale: 1-2 frases sobre quais itens usou e por quê.`

// ---------- sessões (conversa com contexto) ----------
export interface Turn { q: string, answer: string, found: boolean, citations: Record<string, any>, related: any[], uncited: number, cost: number, ms: number, at: string, auditId?: string }

/** Últimas trocas para a IA entender a pergunta atual (sem as citações, que só poluem). */
export function sessionContext(turns: Turn[], max = 4) {
  return turns.slice(-max).map(t => `Usuário: ${t.q}\nVocê: ${t.answer.replace(/\s*\[\^[^\]]+\]/g, '').slice(0, 800)}`).join('\n\n')
}

/** O que buscar: a pergunta anterior ajuda a resolver "isso", "ele", "e quando...". */
export const retrievalQuery = (turns: Turn[], q: string) => turns.length ? `${turns.at(-1)!.q}\n${q}` : q

/** Ids citados nas últimas trocas (continuam disponíveis para perguntas de acompanhamento). */
export const carriedIds = (turns: Turn[], max = 4) => [...new Set(turns.slice(-max).flatMap(t => Object.keys(t.citations)))]

/** Corpo legível da sessão no vault. */
export const sessionBody = (turns: Turn[]) => turns.map(t => `## ${t.q}\n\n${t.answer}`).join('\n\n')
