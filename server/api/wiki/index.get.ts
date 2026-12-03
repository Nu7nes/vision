// Páginas da wiki + escrita em andamento.
export default defineEventHandler(async () => ({ pages: await listPages(), writing: writingStatus() }))
