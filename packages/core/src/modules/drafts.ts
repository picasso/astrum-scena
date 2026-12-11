import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { z } from 'astro/zod'

import { validate } from '../config/yaml-file.ts'
import { coreRoutes } from '../integration-parts.ts'
import { DRAFT_PREFIX, type ModuleManifest } from './manifest.ts'

// the drafts of a site: each directory of `src/drafts/` is one, enabled while it is there, and its
// `draft.ts` declares it (`defineDraft`). The core reads a draft as a module of the site's own, so the
// collections, routes, menu, dictionaries and collision checks of modules take it as one more
// manifest; every name of a draft starts with `site-`, which no name of the core or of its modules
// does

export const DRAFTS_DIR = 'src/drafts'
export const DRAFT_FILE = 'draft.ts'

export const draftDir = (root: string, id: string): string => path.resolve(root, DRAFTS_DIR, id)

// the label of a draft's file in errors, relative to the site root
const draftLabel = (id: string, file = DRAFT_FILE): string => `${DRAFTS_DIR}/${id}/${file}`

// the directories of `src/drafts/`, sorted; a hidden entry (`.DS_Store`) is the system's
export function draftIds(root: string): string[] {
	let entries
	try {
		entries = readdirSync(path.resolve(root, DRAFTS_DIR), { withFileTypes: true })
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
		throw error
	}
	return entries
		.filter((entry) => !entry.name.startsWith('.'))
		.map((entry) => {
			if (!entry.isDirectory())
				throw new Error(
					`${DRAFTS_DIR}/${entry.name}: not a draft; a draft is a directory ${draftLabel('<id>')}`,
				)
			return entry.name
		})
		.sort()
}

// the `draft.ts` of each draft directory, absolute; a directory without one fails with its path
export const draftFiles = (root: string): string[] =>
	draftIds(root).map((id) => draftFile(root, id))

const draftFile = (root: string, id: string): string => {
	const file = path.join(draftDir(root, id), DRAFT_FILE)
	if (!statSync(file, { throwIfNoEntry: false })?.isFile())
		throw new Error(`${DRAFTS_DIR}/${id}/: no ${DRAFT_FILE}; a draft declares itself there`)
	return file
}

// the pages of a draft, routed like those of a module; a draft may have none
export const draftPagesDir = (root: string, id: string): string =>
	path.join(draftDir(root, id), 'pages')

const zodSchema = z.custom<z.ZodType>(
	(value) =>
		typeof value === 'object' &&
		value !== null &&
		typeof (value as { safeParse?: unknown }).safeParse === 'function',
	'expected a schema of astro/zod',
)
const names = z.array(z.string().min(1))

// what defineDraft takes, checked at run time: a draft is read with Node's type stripping, so its
// types are not checked; a field of a module a draft may not declare (`mdx`, `tokens`, …) is an
// unrecognized key
const draftManifestSchema = z.strictObject({
	id: z.string().min(1),
	collections: z.record(
		z.string(),
		z.strictObject({
			source: z.strictObject({ base: z.string().min(1), pattern: z.string().min(1) }),
			schema: zodSchema,
		}),
	),
	segments: names,
	menu: names,
	config: zodSchema,
	i18n: z.strictObject({
		namespace: z.string().min(1),
		dictionaries: z.record(z.string(), z.record(z.string(), z.string())),
	}),
})

// the names of a draft outside `site-*`, its id other than its directory, and a key of its
// dictionaries outside its namespace
function draftNameIssues(id: string, draft: z.output<typeof draftManifestSchema>): string[] {
	const unprefixed = (what: string, name: string) =>
		name.startsWith(DRAFT_PREFIX)
			? []
			: [`${what} "${name}" does not start with "${DRAFT_PREFIX}"`]
	const { namespace, dictionaries } = draft.i18n
	const keys = [...new Set(Object.values(dictionaries).flatMap((texts) => Object.keys(texts)))]
	return [
		...(draft.id === id ? [] : [`id "${draft.id}" is not the name of its directory "${id}"`]),
		...unprefixed('id', draft.id),
		...Object.keys(draft.collections).flatMap((name) => unprefixed('collection', name)),
		...draft.segments.flatMap((segment) => unprefixed('segment', segment)),
		...draft.menu.flatMap((segment) => unprefixed('menu segment', segment)),
		...unprefixed('namespace', namespace),
		...keys
			.filter((key) => !key.startsWith(`${namespace}.`))
			.map((key) => `key "${key}" is outside namespace "${namespace}"`),
	]
}

// a draft as the core's code reads a module. Its collections get a version only to fit the type: the
// lock reads the versions of the core's modules alone
const asModule = (root: string, draft: z.output<typeof draftManifestSchema>): ModuleManifest => ({
	...draft,
	collections: Object.fromEntries(
		Object.entries(draft.collections).map(([name, collection]) => [
			name,
			{ ...collection, versions: [1] as const },
		]),
	),
	pagesDir: draftPagesDir(root, draft.id),
	mdx: [],
	directives: [],
	tokens: [],
	dependsOn: [],
	moreDocsKinds: [],
})

// the routes of the drafts' pages; a page outside `[locale]/<segment>/` of a segment its draft declares
// would take a route no gate sees, so it fails naming the file
export function draftRoutes(
	root: string,
	drafts: readonly ModuleManifest[],
): { pattern: string; entrypoint: string }[] {
	const errors: string[] = []
	const routes = drafts.flatMap((draft) => {
		if (!existsSync(draft.pagesDir)) return []
		return coreRoutes(draft.pagesDir).filter((route) => {
			const [, locale, segment] = route.pattern.split('/')
			if (locale === '[locale]' && segment !== undefined && draft.segments.includes(segment))
				return true
			const file = path.relative(root, route.entrypoint).split(path.sep).join('/')
			errors.push(
				`${file}: route "${route.pattern}" is not under /[locale]/<segment> of a segment of draft "${draft.id}" (${draft.segments.join(', ') || 'none'})`,
			)
			return false
		})
	})
	if (errors.length > 0) throw new Error(errors.join('\n'))
	return routes
}

// the import is keyed by the file's mtime, so a restart of `astro dev` after an edit reads the edit
// rather than the module Node cached
async function importDraft(file: string): Promise<unknown> {
	const url = `${pathToFileURL(file).href}?mtime=${Math.trunc(statSync(file).mtimeMs)}`
	return ((await import(/* @vite-ignore */ url)) as { default?: unknown }).default
}

// every draft of the site at `root`, checked; all the problems of all drafts fail together
export async function loadDrafts(root: string): Promise<ModuleManifest[]> {
	const errors: string[] = []
	const drafts: ModuleManifest[] = []
	for (const id of draftIds(root)) {
		const label = draftLabel(id)
		let manifest: unknown
		try {
			manifest = await importDraft(draftFile(root, id))
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			errors.push(
				message.startsWith(`${DRAFTS_DIR}/${id}/`) ? message : `${label}: ${message}`,
			)
			continue
		}
		if (manifest === undefined) {
			errors.push(`${label}: no default export; export default defineDraft({ … })`)
			continue
		}
		let draft: z.output<typeof draftManifestSchema>
		try {
			draft = validate(draftManifestSchema, manifest, label)
		} catch (error) {
			errors.push((error as Error).message)
			continue
		}
		const issues = draftNameIssues(id, draft)
		if (issues.length > 0) errors.push(...issues.map((issue) => `${label}: ${issue}`))
		else drafts.push(asModule(root, draft))
	}
	if (errors.length > 0) throw new Error(errors.join('\n'))
	return drafts
}
