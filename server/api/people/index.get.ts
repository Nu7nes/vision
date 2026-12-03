import { resolvePerson } from '../../lib/people'

export default defineEventHandler(async () => {
  const people = await listPeople()
  const authors = await conversationAuthors()
  return {
    people,
    // nomes das conversas que ainda não estão ligados a nenhuma pessoa
    unknown: authors.filter(a => !resolvePerson(a.name, people)),
  }
})
