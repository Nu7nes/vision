// Janela de correção: qualquer tela abre para um item.
export interface CorrectTarget { id: string, statement: string, quote?: string }
export const useCorrect = () => {
  const current = useState<CorrectTarget | null>('correct-item', () => null)
  const saved = useState<string | null>('correct-saved', () => null) // último item corrigido (para filas tirarem da lista)
  return { current, saved, open: (it: CorrectTarget) => { current.value = { id: it.id, statement: it.statement, quote: it.quote } }, close: () => { current.value = null } }
}
