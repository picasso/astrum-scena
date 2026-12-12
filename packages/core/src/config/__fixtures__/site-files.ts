import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'astro/zod'
import { stringify } from 'yaml'

import { resolveSiteLock, SITE_CONFIG_PATH, SITE_LOCK_PATH } from '../lock.ts'

// the site's site.yaml (an object or its text) as a site edits it, without resolving the lock
export function writeSiteConfig(root: string, config: object | string): string {
	mkdirSync(root, { recursive: true })
	writeFileSync(
		path.join(root, SITE_CONFIG_PATH),
		typeof config === 'string' ? config : stringify(config),
	)
	return root
}

// the site's site.yaml rewritten by `edit`, as a site edits it, without resolving the lock
export function editSiteConfig(root: string, edit: (source: string) => string): string {
	const file = path.join(root, SITE_CONFIG_PATH)
	writeFileSync(file, edit(readFileSync(file, 'utf8')))
	return root
}

// site.yaml and the lock resolve makes of it with the given drafts, as a site commits both; a test
// that needs a site config builds it here instead of writing a lock by hand. Without `drafts` the
// sections of the config's `drafts` (the demo's, say) are kept as written
export function writeSiteFiles(
	root: string,
	config: object | string,
	drafts: Parameters<typeof resolveSiteLock>[1] = typeof config === 'string'
		? []
		: keptDrafts(config),
): string {
	writeSiteConfig(root, config)
	writeFileSync(path.join(root, SITE_LOCK_PATH), resolveSiteLock(root, drafts))
	return root
}

// the drafts a config's `drafts` names, each section kept as it is written: a rewrite of a site's other
// settings keeps its drafts without importing their `draft.ts`
export const keptDrafts = (config: {
	drafts?: Readonly<Record<string, unknown>> | undefined
}): Parameters<typeof resolveSiteLock>[1] =>
	Object.keys(config.drafts ?? {}).map((id) => ({ id, config: z.unknown() }))
