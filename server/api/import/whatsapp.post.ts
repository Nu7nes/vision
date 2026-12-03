export default defineEventHandler(async (event) => {
  const parts = await readMultipartFormData(event) ?? []
  const files = parts.filter(p => p.filename && /\.(zip|txt)$/i.test(p.filename))
  if (!files.length) throw createError({ statusCode: 400, message: 'envie o .zip (ou .txt) exportado do WhatsApp' })
  // importação NÃO processa automaticamente: pode ser grande; o usuário vê a estimativa e decide.
  const extract = parts.find(p => p.name === 'extract')?.data.toString() === 'true'
  const results = []
  for (const f of files) results.push(await importWhatsapp(f.filename!, f.data, { extract }))
  for (const r of results) emit('import.done', { chat: r.chat, captures: r.captures.length, newMessages: r.newMessages })
  return results
})
