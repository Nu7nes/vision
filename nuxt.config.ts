export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  modules: ['@nuxt/ui', 'motion-v/nuxt'],
  css: ['~/assets/css/main.css'],
  app: { pageTransition: { name: 'page', mode: 'out-in' }, head: { title: 'Vision', htmlAttrs: { lang: 'pt-BR' } } },
  icon: { serverBundle: 'local', clientBundle: { scan: true } },
  runtimeConfig: {
    // sobrescreva via env: NUXT_DATABASE_URL, NUXT_VAULT_DIR, NUXT_GIT_REMOTE, NUXT_AI_*
    databaseUrl: 'postgres://vision:vision@localhost:8501/vision',
    vaultDir: './vault',
    gitRemote: '',
    // Qualquer API compatível com OpenAI
    aiBaseUrl: 'https://api.openai.com/v1',
    aiApiKey: '',
    aiModelExtract: 'gpt-5.6-luna',       // extração de fatos/inferências + imagens
    aiModelStrong: 'gpt-5.4-mini',        // escalada (extração ruim) e, depois, wiki
    aiModelCheap: 'gpt-5-nano',           // usado acima de 80% do orçamento
    aiModelTranscribe: 'gpt-transcribe', // padrão para todo áudio (melhor em pt-BR; 4o-* descontinuados em 2027-02-26)
    aiModelDiarize: '', // vazio = sem diarização automática (disponível só no "Retranscrever")
    aiModelEmbed: 'text-embedding-3-small',
    aiReasoningEffort: 'low',             // tokens de raciocínio são cobrados como saída
    aiBudgetUsd: 5,                       // orçamento mensal; 0 = sem limite
  },
})
