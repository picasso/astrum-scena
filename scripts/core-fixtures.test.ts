import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { isShippedBy } from './lib/upgrading.ts'

const CORE = fileURLToPath(new URL('../packages/core', import.meta.url))
const FIXTURES_DIR = '__fixtures__'
const FIXTURES_RULE = `!src/**/${FIXTURES_DIR}`

// the paths under the core's src/ relative to the package, as `files` matches them
const coreSources = (): string[] =>
	readdirSync(path.join(CORE, 'src'), { recursive: true, encoding: 'utf8' }).map(
		(file) => `src/${file.split(path.sep).join('/')}`,
	)

// a segment naming a fixture outside a `__fixtures__` directory starts another convention
const strayFixtures = (files: readonly string[]): string[] =>
	files.filter((file) => {
		const segments = file.split('/')
		const fixtures = segments.indexOf(FIXTURES_DIR)
		const outside = fixtures < 0 ? segments : segments.slice(0, fixtures)
		return outside.some((segment) => /fixture/i.test(segment))
	})

const fixtureRules = (files: readonly string[]): string[] =>
	files.filter((rule) => /fixture/i.test(rule))

// the core's test fixtures follow one convention, a `__fixtures__` directory beside their tests, so
// `files` leaves them all out with one rule and a new fixture cannot ship by its name
describe('core test fixtures', () => {
	const files = (
		JSON.parse(readFileSync(path.join(CORE, 'package.json'), 'utf8')) as { files: string[] }
	).files

	it('all sit in __fixtures__ directories', () => {
		expect(strayFixtures(coreSources())).toEqual([])
	})

	it('are left out of the package by one rule of `files`', () => {
		expect(fixtureRules(files)).toEqual([FIXTURES_RULE])
		const fixtures = coreSources().filter((file) => file.split('/').includes(FIXTURES_DIR))
		expect(fixtures.length).toBeGreaterThan(0)
		expect(fixtures.filter((file) => isShippedBy(files, file))).toEqual([])
	})

	it('names a fixture file or directory of another convention', () => {
		expect(
			strayFixtures([
				'src/cli/test-fixtures.ts',
				'src/config/fixtures/site.ts',
				'src/components/test-fixtures/a.astro',
				'src/config/__fixtures__/site.ts',
				'src/config/__fixtures__/fixture-site/site.yaml',
				'src/config/site.ts',
			]),
		).toEqual([
			'src/cli/test-fixtures.ts',
			'src/config/fixtures/site.ts',
			'src/components/test-fixtures/a.astro',
		])
	})

	it('counts every rule of `files` that names a fixture', () => {
		expect(fixtureRules(['src', FIXTURES_RULE, '!src/config/fixtures'])).toEqual([
			FIXTURES_RULE,
			'!src/config/fixtures',
		])
	})
})
