import { describe, it, expect } from 'vitest'
import { redact } from '../../server/lib/redact'

describe('redact', () => {
  it('mascara atribuições de senha/token/chave', () => {
    expect(redact('DB_PASSWORD=abc123')).toBe('DB_PASSWORD=***')
    expect(redact("senha: 'minhaSenha'")).toBe("senha: '***'")
    expect(redact('API_KEY = "xyz"')).toBe('API_KEY = "***"')
    expect(redact('client_secret: s3cr3t')).toBe('client_secret: ***')
  })

  it('mascara credenciais em URLs', () => {
    expect(redact('postgres://user:pa55@host:5432/db')).toBe('postgres://user:***@host:5432/db')
  })

  it('mascara tokens conhecidos e JWT', () => {
    expect(redact('use sk-proj-abcdefghijklmnopqrstuv')).toBe('use [token omitido]')
    expect(redact('ghp_abcdefghijklmnopqrstuvwxyz12')).toBe('[token omitido]')
    expect(redact('eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4fw')).toBe('[jwt omitido]')
  })

  it('mascara chaves privadas', () => {
    const k = '-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----'
    expect(redact(`x ${k} y`)).toBe('x [chave privada omitida] y')
  })

  it('não altera texto comum', () => {
    const s = 'A senha do wifi é pedida na recepção. HTTPS_ATIVO=N, IP 10.11.0.24'
    expect(redact(s)).toBe(s)
  })
})
