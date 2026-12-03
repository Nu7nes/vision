// O que importa guardar: conhecimento durável do setor. O dia a dia vai para "Irrelevantes" (você confirma o descarte).

export const CATEGORIES = ['regra-de-negocio', 'sistema', 'processo', 'responsabilidade', 'problema', 'decisao', 'contexto', 'cotidiano'] as const
export type Category = typeof CATEGORIES[number]

export const CATEGORY_LABEL: Record<Category, string> = {
  'regra-de-negocio': 'regra de negócio', 'sistema': 'sistema', 'processo': 'processo', 'responsabilidade': 'responsabilidade',
  'problema': 'problema conhecido', 'decisao': 'decisão', 'contexto': 'contexto', 'cotidiano': 'cotidiano',
}

export const relevanceOf = (c?: string) => c === 'cotidiano' ? 'irrelevante' : 'relevante'

export const FOCUS_RULES = `PRIORIDADE: o objetivo é absorver o conhecimento durável do setor de logística. Classifique cada item em "category":
- regra-de-negocio: regras, condições, prazos, cálculos, exceções ("pedido acima de X vai por transportadora Y").
- sistema: como um sistema/tabela/API/servidor funciona, se integra ou é configurado.
- processo: passo a passo de uma rotina do setor (inventário, recebimento, expedição...).
- responsabilidade: quem cuida do quê, a quem recorrer.
- problema: bug, falha recorrente, limitação conhecida, gambiarra e por quê.
- decisao: decisão tomada e o motivo.
- contexto: informação de fundo útil que não cabe nas anteriores.
- cotidiano: combinações do dia a dia sem valor duradouro (horários, "me manda", "já vou ver", cobranças, saudações, status momentâneo).
Prefira extrair itens das categorias de conhecimento; só registre "cotidiano" se não houver nada melhor no material.`

export interface Classified { id: string, category: Category }

/** Lotes para reclassificar itens antigos. */
export function classifyBatches<T extends { id: string }>(items: T[], size = 100): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Aceita só ids enviados e categorias conhecidas. */
export function acceptClassified(sent: string[], got: { id: string, category: string }[]): Classified[] {
  const ok = new Set(sent)
  const seen = new Set<string>()
  return got.filter(g => ok.has(g.id) && (CATEGORIES as readonly string[]).includes(g.category) && !seen.has(g.id) && seen.add(g.id)) as Classified[]
}
