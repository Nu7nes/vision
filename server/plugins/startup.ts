export default defineNitroPlugin(() => {
  ;(async () => {
    for (let i = 1; ; i++) {
      try { await migrate(); break } catch (e: any) {
        if (i >= 30) throw e
        console.log(`[startup] aguardando banco... (${e.message})`)
        await new Promise(r => setTimeout(r, 2000))
      }
    }
    await gitInit()
    await reindexAll()
    const n = await reindexAudit()
    console.log(`[startup] auditoria: ${n} chamadas de IA carregadas`)
  })().catch(e => console.error('[startup] erro:', e))
})
