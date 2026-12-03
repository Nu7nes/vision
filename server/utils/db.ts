import pg from 'pg'

let pool: pg.Pool | null = null

export function db() {
  if (!pool) pool = new pg.Pool({ connectionString: useRuntimeConfig().databaseUrl })
  return pool
}

// O banco é um ÍNDICE derivado dos .md — pode ser apagado e reconstruído a qualquer momento.
export async function migrate() {
  await db().query(`
    create extension if not exists vector;
    create extension if not exists unaccent;
    -- unaccent não é IMMUTABLE; este wrapper permite usá-lo em coluna gerada
    create or replace function immutable_unaccent(text) returns text
      language sql immutable parallel safe strict
      as $f$ select public.unaccent('public.unaccent'::regdictionary, $1) $f$;

    create table if not exists documents (
      id          text primary key,
      path        text not null unique,
      type        text not null default 'raw',
      title       text,
      source      text,
      tags        text[] not null default '{}',
      created_at  timestamptz not null,
      body        text not null,
      hash        text not null,
      tsv tsvector generated always as (
        setweight(to_tsvector('portuguese', immutable_unaccent(coalesce(title, ''))), 'A') ||
        setweight(to_tsvector('portuguese', immutable_unaccent(body)), 'B')
      ) stored
    );
    create index if not exists documents_tsv_idx on documents using gin (tsv);
    create index if not exists documents_created_idx on documents (created_at desc);

    -- Conhecimento extraído pela IA (derivado dos arquivos extractions/*.md)
    create table if not exists items (
      id          text primary key,
      document_id text not null references documents(id) on delete cascade,
      capture_id  text not null,
      kind        text not null,            -- fact | inference | question
      statement   text not null,
      quote       text,
      confidence  real,
      reasoning   text,
      status      text not null default 'auto', -- auto | confirmed | rejected
      topics      text[] not null default '{}',
      created_at  timestamptz not null
    );
    create index if not exists items_capture_idx on items (capture_id);
    alter table items add column if not exists category text;
    alter table items add column if not exists relevance text;

    -- Embeddings dos itens (para "Perguntar"). Derivado: pode ser recalculado.
    create table if not exists item_vectors (
      item_id   text primary key,
      hash      text not null,
      model     text not null,
      embedding vector(1536) not null
    );

    -- Mensagens de WhatsApp já importadas (evita duplicar em reimportações)
    create table if not exists wa_messages (
      hash        text primary key,
      document_id text not null references documents(id) on delete cascade
    );

    -- Auditoria de chamadas de IA (derivada de vault/audit/*.jsonl)
    create table if not exists ai_calls (
      id               text primary key,
      ts               timestamptz not null,
      stage            text not null,
      model            text not null,
      requested_model  text not null,
      downgraded       boolean not null default false,
      budget_note      text,
      capture_id       text,
      input_tokens     int,
      cached_tokens    int,
      output_tokens    int,
      reasoning_tokens int,
      audio_seconds    real,
      cost             double precision,
      ms               int not null,
      status           text not null,
      error            text,
      rationale        text,
      output           jsonb
    );
    create index if not exists ai_calls_ts_idx on ai_calls (ts desc);
    create index if not exists ai_calls_capture_idx on ai_calls (capture_id);

    -- Fase 3: pedaços de texto com embeddings (vazio por enquanto)
    create table if not exists chunks (
      id          bigserial primary key,
      document_id text not null references documents(id) on delete cascade,
      idx         int not null,
      content     text not null,
      hash        text not null,
      model       text,
      embedding   vector(1536)
    );
  `)
}
