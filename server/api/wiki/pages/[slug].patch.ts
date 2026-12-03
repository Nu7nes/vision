// Ações sobre uma página: approve | revert | edit (texto escrito à mão)
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')!
  const body = await readBody<{ action: 'approve' | 'revert' | 'edit', markdown?: string, title?: string }>(event)
  const page = body.action === 'approve' ? await approvePage(slug)
    : body.action === 'revert' ? await revertPage(slug)
    : body.action === 'edit' && typeof body.markdown === 'string' ? await editPage(slug, body.markdown, body.title)
    : null
  if (!page) throw createError({ statusCode: 400, message: 'ação inválida' })
  emit('wiki.changed', {})
  return page
})
