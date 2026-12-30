import { z } from 'astro/zod'

import { KEBAB_CASE_PATTERN } from './kebab-case.ts'

// what the addresses of a site look like; lib/content/routes.ts builds every address from it

export const DEFAULT_ALBUMS_SEGMENT = 'portfolio'

// a page or a section of the site by its template, down to its own trailing slash
const PLANNED_ADDRESS = /^\/\{lang\}\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)+$/

export const addressesSchema = z
	.object({
		localePrefix: z.boolean().default(true).meta({
			description:
				'Whether every address starts with its locale, `/en/articles/`. `false` drops it, `/articles/`, and needs a single locale in `content.locales`; a second language later needs the prefix back, which moves every page. Choose it before the launch: the core writes no redirects from the old addresses.',
		}),
		albumsSegment: z
			.string()
			.regex(KEBAB_CASE_PATTERN, { message: 'expected a path segment such as `albums`' })
			.default(DEFAULT_ALBUMS_SEGMENT)
			.meta({
				description:
					"The path segment of the album section, its albums and photos: `albums` serves `/{locale}/albums/<album>/<photo>/`. A menu item names the same segment; the section's heading is the dictionary's `nav.portfolio`. Choose it before the launch: the core writes no redirects from the old addresses.",
			}),
		// optional rather than defaulted, so the lock of a site without the list has no key
		planned: z
			.array(
				z.string().regex(PLANNED_ADDRESS, {
					message: 'expected a template of a section such as `/{lang}/tours/`',
				}),
			)
			.min(1)
			.refine((addresses) => new Set(addresses).size === addresses.length, {
				message: 'addresses.planned must not repeat an address',
			})
			.optional()
			.meta({
				description:
					'The sections and pages the site does not have yet, as `/{lang}/tours/` templates. `astrum-scena dist check` lets a link to one, or to a page under it, pass although it is not built; a visitor who follows the link gets the not-found page. Once the address is built the check fails until its entry is removed.',
			}),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The addresses of the pages.' })

export type Addresses = z.infer<typeof addressesSchema>

export const DEFAULT_ADDRESSES: Addresses = addressesSchema.parse({})

// the segments of the core's pages beside the album section. The schema reads no disk, so they are
// written out here; a test compares them with the files of `src/pages`
export const CORE_SECTIONS = ['articles', 'contacts'] as const

// the names at the root of a site that are no page of a locale, each with its owner. Without the
// locale prefix a page would share the root with them; the album section may take none in either mode,
// so a change of `localePrefix` never brings a new error
export function serviceNames(images: {
	publicPath?: string | undefined
}): ReadonlyMap<string, string> {
	const mediaRoot = images.publicPath?.split('/')[1]
	return new Map([
		...(mediaRoot === undefined
			? []
			: [[mediaRoot, `the images (images.publicPath ${images.publicPath})`] as const]),
		['404', "the core's not-found page"],
		['rights', "the core's /rights/ page"],
		['status', "the core's /status/ page"],
		['api', "the site's functions (/api/)"],
		['cdn-cgi', 'Cloudflare (/cdn-cgi/)'],
	])
}

// the issues of the section that depend on the rest of the config; `modules` are the segments of the
// enabled modules with the module's id
export function addressIssues(
	addresses: Addresses,
	site: {
		locales: readonly string[]
		images: { publicPath?: string | undefined }
		modules: readonly { id: string; segments: readonly string[] }[]
	},
): { path: string[]; message: string }[] {
	const { localePrefix, albumsSegment } = addresses
	const module = site.modules.find(({ segments }) => segments.includes(albumsSegment))
	const owner = CORE_SECTIONS.some((segment) => segment === albumsSegment)
		? `the core's ${albumsSegment} section`
		: (serviceNames(site.images).get(albumsSegment) ?? (module && `module "${module.id}"`))
	return [
		...(localePrefix || site.locales.length === 1
			? []
			: [
					{
						path: ['addresses', 'localePrefix'],
						message: `false needs a single locale; content.locales has ${site.locales.length}: ${site.locales.join(', ')}`,
					},
				]),
		...(owner === undefined
			? []
			: [
					{
						path: ['addresses', 'albumsSegment'],
						message: `"${albumsSegment}" is taken by ${owner}`,
					},
				]),
	]
}
