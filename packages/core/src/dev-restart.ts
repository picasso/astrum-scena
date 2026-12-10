import path from 'node:path'

import { COLLECTION_SOURCES } from './config/collection-sources.ts'
import { CATEGORIES_CONFIG_PATH } from './lib/content/files.ts'
import type { ModuleManifest } from './modules/manifest.ts'
import { moduleCollections } from './modules/registry.ts'
import { OVERRIDES_DIR } from './overrides/points.ts'

// the directories and files whose new or removed entries change what astro:config:setup reads: a
// replacement point of src/overrides, a content file of the core or of an enabled module (the
// snapshot behind the collision, menu and sitemap checks), a taxonomy file of src/content/config and
// `theme.favicon.file`. An edit of an
// existing one restarts nothing: Vite reloads an override and the content layer a document
export type SetupRestartPaths = { dirs: string[]; files: string[] }

export function setupRestartPaths(
	siteRoot: string,
	modules: readonly ModuleManifest[],
	faviconFile?: string,
): SetupRestartPaths {
	const sources = [
		...Object.values(COLLECTION_SOURCES),
		...Object.values(moduleCollections(modules)).map((collection) => collection.source),
	]
	return {
		dirs: [
			OVERRIDES_DIR,
			path.dirname(CATEGORIES_CONFIG_PATH),
			...sources.map((source) => source.base),
		].map((dir) => path.resolve(siteRoot, dir)),
		files: faviconFile === undefined ? [] : [faviconFile],
	}
}

// astro restarts the setup only for an event on a file it was given with addWatchFile, and a file
// that does not exist yet cannot be one; so an `add` or `unlink` under a restart path calls `restart`
export function setupRestartListener(
	paths: SetupRestartPaths,
	restart: () => void,
): (file: string) => void {
	return (file) => {
		const target = path.resolve(file)
		if (
			paths.files.includes(target) ||
			paths.dirs.some((dir) => target.startsWith(`${dir}${path.sep}`))
		)
			restart()
	}
}
