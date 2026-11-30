import { guardApiHost } from '@picasso-ai/astrum-scena/contact'

// the part of the Pages Function context the middleware reads, without @cloudflare/workers-types
type PagesContext = { request: Request; next: () => Promise<Response> }

export const onRequest = ({ request, next }: PagesContext) => guardApiHost(request, next)
