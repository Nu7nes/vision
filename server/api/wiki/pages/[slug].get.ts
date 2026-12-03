import { pageLinks } from '../../../lib/wiki'
// Uma página, com os itens citados (para mostrar a fonte de cada frase).
export default defineEventHandler(async (event) => {
  const page = await getPage(getRouterParam(event, 'slug')!)
  if (!page) throw createError({ statusCode: 404 })
  page.fresh = await pageFresh(page)
  const { rows } = page.sources.length
    ? await db().query('select id, capture_id, kind, statement, quote from items where id = any($1)', [page.sources])
    : { rows: [] }
  const citations = Object.fromEntries(rows.map((r: any) => [r.id, r]))
  // páginas que existem (para os links [[...]])
  const all = await listPages()
  const existing = all.map(p => p.slug)
  // quem cita esta página com [[...]]
  const backlinks = all.filter(p => p.slug !== page.slug && p.body && pageLinks(p.body).includes(page.slug))
    .map(p => ({ slug: p.slug, title: p.title, kind: p.kind }))
  return { page, citations, existing, backlinks }
})
