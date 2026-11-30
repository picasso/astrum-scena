import { z } from 'astro/zod'

// imported for its side effect before any schema is built: an object schema otherwise probes
// `Function` when it is constructed to pick a compiled parser, and the site's CSP has no
// 'unsafe-eval', so in the browser the probe raises a CSP violation. Every module that builds a schema
// on a client graph imports this first
z.config({ jitless: true })
