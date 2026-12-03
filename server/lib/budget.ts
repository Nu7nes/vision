export interface BudgetInput {
  spent: number       // gasto no mês (US$)
  budget: number      // orçamento mensal (0 = sem limite)
  requested: string   // modelo pedido para a etapa
  cheap?: string      // modelo de fallback; ausente = etapa não rebaixável
}

export interface BudgetDecision { allowed: boolean, model: string, downgraded: boolean, reason?: string }

export function decideModel({ spent, budget, requested, cheap }: BudgetInput): BudgetDecision {
  if (!budget) return { allowed: true, model: requested, downgraded: false }
  const pct = spent / budget
  if (pct >= 1) {
    return { allowed: false, model: requested, downgraded: false,
      reason: `orçamento mensal atingido (US$${spent.toFixed(2)} de US$${budget.toFixed(2)})` }
  }
  if (pct >= 0.8 && cheap && cheap !== requested) {
    return { allowed: true, model: cheap, downgraded: true,
      reason: `acima de 80% do orçamento (US$${spent.toFixed(2)} de US$${budget.toFixed(2)}): usando ${cheap} no lugar de ${requested}` }
  }
  return { allowed: true, model: requested, downgraded: false }
}
