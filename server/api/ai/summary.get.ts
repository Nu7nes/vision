// Visão geral do uso da IA no mês: orçamento, gasto por etapa/modelo, fila.
export default defineEventHandler(async () => {
  const m = stageModels()
  const spent = await monthSpent()
  const { rows: byStage } = await db().query(
    `select stage, model, count(*)::int as calls, coalesce(sum(cost),0)::float as cost,
            coalesce(sum(input_tokens),0)::int as input_tokens, coalesce(sum(output_tokens),0)::int as output_tokens,
            coalesce(sum(audio_seconds),0)::float as audio_seconds,
            count(*) filter (where status = 'error')::int as errors, count(*) filter (where downgraded)::int as downgraded
     from ai_calls where ts >= date_trunc('month', now()) and status <> 'blocked'
     group by stage, model order by cost desc`)
  const { rows: q } = await db().query(
    `select count(*)::int as pending from documents d
     where d.type = 'raw' and not exists (select 1 from documents x where x.id = d.id || '.x')`)
  return {
    enabled: aiEnabled(), budget: m.budget, spent, byStage, queue: queueStatus(), unprocessed: q[0].pending,
    models: { extract: m.extract, strong: m.strong, cheap: m.cheap, transcribe: m.transcribe, diarize: m.diarize, embed: m.embed },
  }
})
