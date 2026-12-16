import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { SOURCE_PATH } from './__fixtures__/wordpress/dump.ts'
import { privateFolderMatcher } from './media.ts'
import {
	parseSourceConfig,
	siteIssues,
	sourceConfigIssues,
	sourceConfigSchema,
} from './source-config.ts'

type SiteContent = Parameters<typeof siteIssues>[1]

// the part of a site's content section the source config is checked against
const content = (locales: string[]): SiteContent =>
	({
		locales,
		referenceLocale: locales[0],
		taxonomy: { categories: ['journeys', 'studies'], dimensions: { events: {} } },
	}) as unknown as SiteContent

const fixture = async (): Promise<Record<string, unknown>> =>
	parse(await readFile(SOURCE_PATH, 'utf8')) as Record<string, unknown>

describe('sourceConfigSchema', () => {
	it('fills the defaults of a minimal config, which turns every optional feature off', () => {
		const config = sourceConfigSchema.parse({
			version: 1,
			language: { adapter: 'monolingual' },
		})
		expect(config).toEqual({
			version: 1,
			tablePrefix: 'wp_',
			language: { adapter: 'monolingual' },
			roots: { albums: [], articles: [] },
			skipPages: [],
			taxonomies: { tags: [], places: [], dimensions: {} },
			postFormats: {},
			anchors: {},
			placeholderMarkers: [],
		})
		expect(privateFolderMatcher(config, [])).toBeUndefined()
	})

	it('names an unknown key by its path', async () => {
		const value = await fixture()
		expect(
			sourceConfigIssues({ ...value, language: { adapter: 'qtranslate', extra: 1 } }),
		).toEqual(['language.extra: unknown key'])
		expect(sourceConfigIssues({ ...value, mediaFolder: {} })).toEqual([
			'mediaFolder: unknown key',
		])
		// the key of the media folders before the media adapters
		expect(sourceConfigIssues({ ...value, mediaFolders: { taxonomy: 'folders' } })).toEqual([
			'mediaFolders: unknown key',
		])
	})

	it('rejects a malformed anchor, table prefix or private pattern', async () => {
		const value = await fixture()
		expect(sourceConfigIssues({ ...value, anchors: { about: '1003' } })[0]).toMatch(
			/^anchors\.about: /,
		)
		expect(sourceConfigIssues({ ...value, tablePrefix: 'wp-' })[0]).toMatch(/^tablePrefix: /)
		expect(
			sourceConfigIssues({
				...value,
				media: { adapter: 'wp-media-folder', privatePattern: '(' },
			}),
		).toEqual(['media.privatePattern: must be a valid regular expression'])
	})

	it('rejects an unknown media adapter', async () => {
		const value = await fixture()
		expect(sourceConfigIssues({ ...value, media: { adapter: 'nextgen' } })[0]).toMatch(
			/^media\.adapter: /,
		)
	})

	it('takes an article or skip for each post format, and never skips standard', async () => {
		const value = await fixture()
		expect(
			sourceConfigIssues({ ...value, postFormats: { video: 'article', aside: 'skip' } }),
		).toEqual([])
		expect(sourceConfigIssues({ ...value, postFormats: { video: 'page' } })[0]).toMatch(
			/^postFormats\.video: /,
		)
		expect(sourceConfigIssues({ ...value, postFormats: { standard: 'skip' } })).toEqual([
			'postFormats: standard is always an article and cannot be skipped',
		])
	})
})

describe('parseSourceConfig against the site', () => {
	it('accepts the adapter that fits the locales', async () => {
		const value = await fixture()
		expect(() => parseSourceConfig(value, content(['ru', 'en']), 'source.yaml')).not.toThrow()
		const monolingual = { ...value, language: { adapter: 'monolingual' } }
		expect(() => parseSourceConfig(monolingual, content(['en']), 'source.yaml')).not.toThrow()
	})

	it.each([
		[['en'], 'qtranslate', 'qtranslate needs a site of two or more locales'],
		[['ru', 'en'], 'monolingual', 'monolingual needs a site of one locale'],
	])('fails on the locales %j with the adapter %s', async (locales, adapter, message) => {
		const value = { ...(await fixture()), language: { adapter } }
		expect(() => parseSourceConfig(value, content(locales), 'source.yaml')).toThrow(message)
	})

	it('fails on a root category or a dimension the site does not have', async () => {
		const value = await fixture()
		const issues = siteIssues(
			sourceConfigSchema.parse({
				...value,
				roots: { albums: [{ page: 'portfolio', category: 'sports' }], articles: [] },
				taxonomies: { dimensions: { events: 'competition', teams: 'team' } },
			}),
			content(['ru', 'en']),
		)
		expect(issues).toEqual([
			'roots.albums.0.category: "sports" is no category of the site [journeys, studies]',
			'taxonomies.dimensions.teams: no dimension of the site [events]',
		])
	})

	it('names the file and every issue', async () => {
		expect(() =>
			parseSourceConfig({ version: 2 }, content(['en']), 'data/source.yaml'),
		).toThrow(/^data\/source\.yaml:\n {2}- version: /)
	})
})
