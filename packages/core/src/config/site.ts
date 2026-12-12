export * from './site-schema.ts'

// the config the last successful astro:config:setup parsed from the lock (src/index.ts), so a lock
// written while `astro dev` restarts never reaches a page before a setup accepted it; the build fails
// on an invalid lock in that setup
export { site } from 'virtual:astrum-scena/site-config'
