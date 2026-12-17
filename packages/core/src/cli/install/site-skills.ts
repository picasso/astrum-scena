import { isMigrationClosed, siteLockPath } from '../../config/loader.ts'
import { SITE_EDIT_HINT } from '../../config/lock.ts'
import type { CliContext } from '../context.ts'
import {
	type CoreBundle,
	type Extension,
	MIGRATION_PHASE,
	readCoreBundle,
	readExtensions,
} from './bundle.ts'
import {
	inspect,
	type ItemState,
	type OrphanSkill,
	orphanSkills,
	type SiteItem,
	siteItems,
} from './site-items.ts'

// what `install` and the gate `skills` both read: the bundle of the core, the extensions the site
// installed, each item with its state in the site and the stamped skills nothing ships any more

export type SiteSkills = {
	core: CoreBundle
	extensions: readonly Extension[]
	items: readonly { item: SiteItem; state: ItemState }[]
	orphans: readonly OrphanSkill[]
}

export function readSiteSkills(context: CliContext): SiteSkills {
	const core = readCoreBundle(context.coreRoot)
	const extensions = readExtensions(context.root, core)
	const items = siteItems(context.root, [
		...core.items,
		...extensions.flatMap((extension) => extension.items),
	]).map((item) => ({ item, state: inspect(item) }))
	const shipped = new Set([
		...core.skills,
		...extensions.flatMap((extension) => extension.skills),
	])
	return { core, extensions, items, orphans: orphanSkills(context.root, shipped) }
}

// the extensions of the migration phase while the site has closed it
export const closedPhaseExtensions = (
	context: CliContext,
	extensions: readonly Extension[],
): Extension[] => {
	const ofPhase = extensions.filter((extension) => extension.phase === MIGRATION_PHASE)
	return ofPhase.length > 0 && isMigrationClosed(context.root, siteLockPath(context.env))
		? ofPhase
		: []
}

// where the closed phase is decided: the lock, which an edit of site.yaml reaches only through resolve
export const closedPhaseSource = (context: CliContext): string =>
	`migration.closed in ${siteLockPath(context.env)}; ${SITE_EDIT_HINT}`

// one extension as a summary names it: `<name> <version>: <n> skills`
export const extensionSummary = (extension: Extension): string =>
	`${extension.name} ${extension.version}: ${extension.skills.length} skills`
