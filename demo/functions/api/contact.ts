import { type ContactEnv, handleContact } from '@picasso-ai/astrum-scena/contact'

// the part of the Pages Function context the wrapper reads, without @cloudflare/workers-types
type PagesContext = { request: Request; env: ContactEnv }

export const onRequestPost = ({ request, env }: PagesContext) => handleContact(request, env)
