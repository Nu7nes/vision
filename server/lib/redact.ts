/** Mascara segredos antes de enviar texto para a IA (o vault guarda o original). */
export function redact(s: string) {
  return s
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[chave privada omitida]')
    .replace(/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g, '[jwt omitido]')
    .replace(/\b(?:sk|pk|rk)-[\w-]{16,}|\b(?:ghp|gho|ghs|github_pat|xox[abp])_[\w-]{16,}/g, '[token omitido]')
    .replace(/(:\/\/[^:/\s@]+:)[^@\s]+@/g, '$1***@')
    .replace(/(\b[\w.-]*(?:pass(?:word)?|senha|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[\w.-]*\s*[=:]\s*)(['"]?)[^\s'"]+\2/gi,
      (_, k, q) => `${k}${q}***${q}`)
}
