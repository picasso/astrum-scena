import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

// the knowledge of one WordPress site belongs in its migration source config and its site config,
// never in the package code: these are the literals the first migrated site left there. The folder
// taxonomy of a media plugin is the knowledge of its adapter, so `media.ts` alone names it
const SITE_LITERALS: [name: string, pattern: RegExp, allowedIn?: string][] = [
	['a media folder taxonomy', /wpmf-category|zumedia-folders/, 'media.ts'],
	['the private folder pattern', /_private\b/],
	['the place taxonomy', /['"`]location['"`]/],
	['the album root slug', /['"`]portfolio['"`]/],
	['a root slug', /\b(?:slug|page)\s*(?:===|!==|==|:)\s*['"`](?:portfolio|articles)['"`]/],
	['an anchor legacy id', /['"`]wp:[a-z_-]+:\d+['"`]/],
	['the placeholder marker of the first site', /пока ничего не придумал/i],
	['the count of unmatched masters', /(?=.*master)(?=.*\b34\b)/i],
	['a literal locale', /(?<!lang=)['"`](?:ru|en)['"`]|\.(?:ru|en)\b(?!\s*\()/],
]

// `file` is relative to the package sources
function findSiteLiterals(text: string, file = ''): string[] {
	return SITE_LITERALS.filter(
		([, pattern, allowedIn]) => allowedIn !== file && pattern.test(text),
	).map(([name]) => name)
}

const SRC = import.meta.dirname

async function packageCode(): Promise<string[]> {
	const entries = await readdir(SRC, { recursive: true, withFileTypes: true })
	return entries
		.filter(
			(entry) =>
				entry.isFile() &&
				entry.name.endsWith('.ts') &&
				!entry.name.endsWith('.test.ts') &&
				!path.relative(SRC, entry.parentPath).split(path.sep).includes('__fixtures__'),
		)
		.map((entry) => path.join(entry.parentPath, entry.name))
		.sort()
}

describe('site literals in the package code', () => {
	it('finds none outside the tests and the fixtures', async () => {
		const files = await packageCode()
		expect(files).toContain(path.join(SRC, 'wordpress', 'normalize.ts'))
		expect(files).toContain(path.join(SRC, 'media.ts'))
		const found: string[] = []
		for (const file of files) {
			const lines = (await readFile(file, 'utf8')).split('\n')
			lines.forEach((line, index) => {
				for (const name of findSiteLiterals(line, path.relative(SRC, file)))
					found.push(`${path.relative(SRC, file)}:${index + 1}: ${name}`)
			})
		}
		expect(found).toEqual([])
	})

	it.each([
		["const taxonomy = 'wpmf-category'", 'a media folder taxonomy'],
		["term.taxonomy === 'zumedia-folders'", 'a media folder taxonomy'],
		['if (/_private/i.test(name)) return', 'the private folder pattern'],
		["term.taxonomy === 'location'", 'the place taxonomy'],
		["const ROOTS = ['portfolio']", 'the album root slug'],
		["if (page.slug === 'articles') continue", 'a root slug'],
		["const ABOUT = 'wp:page:1003'", 'an anchor legacy id'],
		["const MARKER = 'Пока ничего не придумал'", 'the placeholder marker of the first site'],
		['export const EXTRA_MASTERS_COUNT = 34', 'the count of unmatched masters'],
		["const locale = 'en'", 'a literal locale'],
		['const title = value.ru || value.en', 'a literal locale'],
	])('catches the probe %s', (probe, name) => {
		expect(findSiteLiterals(probe)).toContain(name)
	})

	it('lets the media adapters alone name the folder taxonomy of a plugin', () => {
		const line = "\t'zu-media': 'zumedia-folders',"
		expect(findSiteLiterals(line, 'media.ts')).toEqual([])
		expect(findSiteLiterals(line, path.join('wordpress', 'normalize.ts'))).toEqual([
			'a media folder taxonomy',
		])
	})

	it.each([
		"collection: 'articles'",
		'`wp:page:${id}`',
		'<html lang="ru">',
		'must be a legacy id such as wp:attachment:12',
		'const MAX_TITLE_LENGTH = 34',
	])('lets the code of the package through: %s', (line) => {
		expect(findSiteLiterals(line)).toEqual([])
	})
})
