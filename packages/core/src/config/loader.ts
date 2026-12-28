import { existsSync } from 'node:fs'
import path from 'node:path'

import { z } from 'astro/zod'

import type { ConsumerEnvName } from '../consumer-env.ts'
import { DEFAULT_ADDRESSES } from './addresses.ts'
import { publicOriginSchema } from './image-location.ts'
import { assertNoRetiredFiles, parseSiteLock, RESOLVE_HINT, SITE_LOCK_PATH } from './lock.ts'
import { localesSchema, originSchema, type SiteConfig } from './site-schema.ts'
import { readYaml, validate } from './yaml-file.ts'

// the only reader of the site's config: site.lock.yaml, the effective config resolve wrote from
// site.yaml (config/lock.ts); its sections (`seo`, `images` and the rest) are slices of the same read.
// It never compares the lock with site.yaml, which is the drift gate's job, and applies no defaults.
// It reads from disk relative to the site root it is given, so the same module serves Astro/Vite
// prerendering, plain Node CLIs, gates, migration and e2e.

// builds from another lock (e.g. a test's); a relative path resolves against the root, an absolute
// one is taken as is
export const SITE_LOCK_ENV = 'SITE_LOCK_PATH' satisfies ConsumerEnvName
export const siteLockPath = (
	env: Readonly<Record<string, string | undefined>> = process.env,
): string => env[SITE_LOCK_ENV] || SITE_LOCK_PATH

const readLock = (root: string, lockPath: string): unknown => {
	assertNoRetiredFiles(root)
	if (!existsSync(path.resolve(root, lockPath)))
		throw new Error(`${lockPath}: missing; ${RESOLVE_HINT}`)
	return readYaml(root, lockPath)
}

export const loadSiteConfig = (root: string, lockPath = siteLockPath()): SiteConfig =>
	parseSiteLock(readLock(root, lockPath), lockPath).site

const deployedSiteSchema = z.object({
	site: z.object({
		origin: originSchema,
		content: z.object({ locales: localesSchema }),
		// a release up to 0.13 had these addresses and wrote no section
		addresses: z
			.object({
				localePrefix: z.boolean().default(DEFAULT_ADDRESSES.localePrefix),
				albumsSegment: z.string().default(DEFAULT_ADDRESSES.albumsSegment),
			})
			.prefault({}),
		images: z.object({ publicOrigin: publicOriginSchema.optional() }),
	}),
})

export type DeployedSite = z.infer<typeof deployedSiteSchema>['site']

// what a check of a deployed site needs of its lock, and nothing else: after a rollback the lock is of
// an earlier core, whose keys and versions the strict parse of this one rejects
export const loadDeployedSite = (root: string, lockPath = siteLockPath()): DeployedSite =>
	validate(deployedSiteSchema, readLock(root, lockPath), lockPath).site

// a section of the whole lock, which is checked as a whole: a lock is strict in every branch
export const loadSiteSection = <K extends keyof SiteConfig>(
	root: string,
	key: K,
	lockPath = siteLockPath(),
): SiteConfig[K] => loadSiteConfig(root, lockPath)[key]

// whether the site closed its migration phase (`migration.closed`). A root without a lock counts as
// open: nothing there can be read, and the gate `config-lock` fails on it by itself
export const isMigrationClosed = (root: string, lockPath = siteLockPath()): boolean =>
	existsSync(path.resolve(root, lockPath)) &&
	loadSiteSection(root, 'migration', lockPath)?.closed === true
