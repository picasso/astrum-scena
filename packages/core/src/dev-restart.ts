import path from 'node:path'

import { COLLECTION_SOURCES } from './config/collection-sources.ts'
import { CATEGORIES_CONFIG_PATH } from './lib/content/files.ts'
import { DRAFT_FILE, DRAFTS_DIR } from './modules/drafts.ts'
import type { ModuleManifest } from './modules/manifest.ts'
import { moduleCollections } from './modules/registry.ts'
import { OVERRIDES_DIR } from './overrides/points.ts'

// the directories and files whose new or removed entries change what astro:config:setup reads: a
// replacement point of src/overrides, a draft or a file of one in src/drafts, a content file of the
// core, of an enabled module or of a draft (the snapshot behind the collision, menu and sitemap
// checks), a taxonomy file of src/content/config and `theme.favicon.file`. An edit of an existing one
// restarts nothing: Vite reloads an override and the content layer a document, and a draft's
// `draft.ts` is a watch file of the setup
export type SetupRestartPaths = { dirs: string[]; files: string[]; drafts: string }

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
			DRAFTS_DIR,
			path.dirname(CATEGORIES_CONFIG_PATH),
			...sources.map((source) => source.base),
		].map((dir) => path.resolve(siteRoot, dir)),
		files: faviconFile === undefined ? [] : [faviconFile],
		drafts: path.resolve(siteRoot, DRAFTS_DIR),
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

// an edit of a draft's `draft.ts` restarts the setup even when it is not a watch file yet: a draft
// whose first setup failed never became one, and its fix arrives as `change`
export function draftEditListener(
	paths: SetupRestartPaths,
	restart: () => void,
): (file: string) => void {
	return (file) => {
		const parts = path.relative(paths.drafts, path.resolve(file)).split(path.sep)
		if (parts.length === 2 && parts[0] !== '..' && parts[1] === DRAFT_FILE) restart()
	}
}
