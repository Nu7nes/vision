# Vision

Segundo cérebro pessoal: capture qualquer coisa (conversas, prints, arquivos, anotações) e consulte depois.

## Rodar

```bash
cp .env.example .env    # opcional: configure GIT_REMOTE para backup no GitHub
docker compose up -d --build
# http://localhost:8500
```

## Arquitetura

- **Fonte da verdade:** `vault/` — arquivos Markdown com frontmatter + `attachments/`, versionados em **git**.
  Cada captura gera um commit (agrupados a cada ~3s) e, se `GIT_REMOTE` estiver configurado, um push.
- **Postgres + pgvector:** apenas **índice derivado** (busca full-text em português, sem acento; embeddings na Fase 3).
  Pode ser apagado sem perda: no boot o app relê o vault e reindexa só o que mudou (hash por arquivo).
- **Portar para outro servidor:** `git clone <vault>` + `docker compose up`. Pronto.

```
vault/
  inbox/2026/11/<id>.md            capturas brutas (type: raw)
  attachments/2026/11/<id>/...     anexos
```

Editou um .md na mão? `POST /api/reindex` (ou reinicie o app).

## API

| Método | Rota | |
|---|---|---|
| POST | `/api/entries` | multipart: `text`, `title`, `source`, `tags` (csv), `files[]` |
| GET | `/api/entries?limit&offset` | recentes |
| GET | `/api/entries/:id` | entrada completa (lida do arquivo) |
| GET | `/api/search?q=` | busca (aceita `"frase"`, `-excluir`, `OR`) |
| POST | `/api/reindex` | ressincroniza índice com o vault |

## Roadmap

1. ✅ Captura (texto, colar print, arrastar arquivo) · git · busca
2. 🟡 IA: ✅ texto, imagens e arquivos de texto → fatos/inferências/perguntas · ✅ tela Revisar · ⏳ PDF, planilha, link, áudio. Extração de conteúdo (PDF, planilha, imagem, link) → **fatos** (com citação literal verificada) e **inferências** (hipóteses a confirmar) → notas por tópico/entidade
3. Embeddings + chat "pergunte à base" com citações · servidor MCP
4. Bot Telegram/WhatsApp · áudio (Whisper) · revisão espaçada · detecção de contradições · autenticação (VPS)
