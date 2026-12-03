// Painel lateral de fonte: qualquer tela abre a origem de um item sem sair de onde está.
export const useSource = () => {
  const open = useState<string | null>('source-item', () => null)
  return { current: open, show: (id: string) => { open.value = id }, close: () => { open.value = null } }
}
