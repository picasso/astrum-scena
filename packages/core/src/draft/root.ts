// the package root as the code Vite compiles sees it: a page of a draft imports its `draft.ts`, which
// imports `defineDraft` from the root, and the root's own entry (`dist/index.js`) is the integration,
// whose graph (Tailwind's native binding, the Astro integrations) the site's bundle must not take in.
// the integration runs only in the config, which Astro loads apart from the site's Vite graph
export { defineDraft } from '../modules/manifest.ts'
