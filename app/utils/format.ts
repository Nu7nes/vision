export const fmtDate = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export const sourceMeta: Record<string, { label: string, icon: string }> = {
  manual: { label: 'Anotação', icon: 'i-lucide-pencil' },
  whatsapp: { label: 'WhatsApp', icon: 'i-lucide-message-circle' },
  reuniao: { label: 'Reunião', icon: 'i-lucide-users' },
  email: { label: 'E-mail', icon: 'i-lucide-mail' },
  codigo: { label: 'Código', icon: 'i-lucide-code' },
  outro: { label: 'Outro', icon: 'i-lucide-shapes' },
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]!))
export const highlight = (s: string) => esc(s).replace(/«/g, '<mark class="bg-primary/20 text-inherit rounded px-0.5">').replace(/»/g, '</mark>')
