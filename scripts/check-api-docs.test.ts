import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { docsProblems } from './check-api-docs.ts'
import {
	collectReference,
	CORE_README,
	docsPaths,
	generateReference,
	linkProblems,
	MIGRATE_WP_CLI,
	MIGRATE_WP_PAGE,
	migrateWpCliPage,
	missingDescriptions,
	missingPages,
	namesPerSurface,
	type Page,
	readmeHeadingProblems,
	schemaFields,
	staleFiles,
	tokenCoverage,
} from './lib/api-docs.ts'
import { extractSnapshot, type Snapshot, SURFACES } from './lib/api-surface.ts'

type Schema = { properties: Record<string, Schema>; [key: string]: unknown }

let snapshot: Snapshot
beforeAll(async () => {
	snapshot = await extractSnapshot()
}, 120_000)

// the snapshot with one site file's schema changed by `edit`
function withSiteFile(file: string, edit: (schema: Schema) => void): Snapshot {
	const copy = structuredClone(snapshot)
	edit((copy['site-files'] as Record<string, Schema>)[file]!)
	return copy
}

const missingNames = (changed: Snapshot) =>
	missingDescriptions(collectReference(changed).pages).map(
		({ surface, name }) => `${surface}: ${name}`,
	)

describe('check:api-docs on the core as it is', () => {
	it('finds every name described and no problem, with names on every surface', () => {
		const reference = collectReference(snapshot)
		expect(reference.problems).toEqual([])
		expect(missingDescriptions(reference.pages)).toEqual([])
		const counts = namesPerSurface(reference.pages)
		for (const surface of SURFACES) expect(counts[surface], surface).toBeGreaterThan(0)
	})

	it('has a reference page for every surface', () => {
		expect(missingPages(collectReference(snapshot).pages)).toEqual([])
	})

	it('renders a default in the Default cell', async () => {
		const pages = await generateReference(collectReference(snapshot), 'reference')
		const row = pages
			.get('reference/mdx-components.md')!
			.split('\n')
			.find((line) => line.includes('id="gallery-columns"'))!
		expect(row.split(/(?<!\\)\|/).map((cell) => cell.trim())[3]).toBe('`3`')
	})

	it('describes a writer by its summary and the gate of the same name by its contract', () => {
		const rows = collectReference(snapshot).pages.find((page) => page.surface === 'cli')!
			.sections[0]!.rows
		const writer = rows.find((row) => row.anchor === 'layout-tokens')!
		const gate = rows.find((row) => row.anchor === 'check-layout-tokens')!
		expect(writer.description).not.toBe(gate.description)
		expect(gate.description).toMatch(/gate/)
	})

	it('quotes a dictionary text as the core ships it', () => {
		const rows = collectReference(snapshot)
			.pages.find((page) => page.surface === 'i18n')!
			.sections.flatMap((section) => section.rows)
		expect(rows.every((row) => row.verbatim)).toBe(true)
	})
})

describe('the fields of a schema', () => {
	it('merges the types of a field across union variants and walks every variant', () => {
		const action = {
			anyOf: [
				{ const: 'none' },
				{
					type: 'object',
					required: ['type'],
					properties: { type: { const: 'album' }, albumId: { type: 'string' } },
				},
				{
					type: 'object',
					required: ['type'],
					properties: {
						type: { const: 'custom', description: 'The kind.' },
						href: { type: 'string', description: 'The link.' },
					},
				},
			],
		}
		const fields = schemaFields({ type: 'object', properties: { action } })
		const type = fields.find((field) => field.path === 'action.type')!
		expect(type.type).toBe('"album" | "custom"')
		expect(type.description).toBe('The kind.')
		expect(fields.find((field) => field.path === 'action.href')?.description).toBe('The link.')
	})

	it("lists a record's object values as a field of their own, with their description", () => {
		const fields = schemaFields({
			type: 'object',
			additionalProperties: {
				type: 'object',
				description: 'One set.',
				properties: { ids: { type: 'array', items: { type: 'string' } } },
			},
		})
		expect(fields.map(({ path, description }) => [path, description])).toEqual([
			['*', 'One set.'],
			['*.ids', undefined],
		])
	})

	it('does not list the values of a record of plain texts', () => {
		const fields = schemaFields({
			type: 'object',
			properties: { title: { type: 'object', additionalProperties: { type: 'string' } } },
		})
		expect(fields.map(({ path }) => path)).toEqual(['title'])
	})
})

describe('a name without a description', () => {
	it('reports every undescribed field of an author file at any depth, all at once', () => {
		const changed = withSiteFile('site.yaml', (schema) => {
			schema.properties.probe = { type: 'string' } as unknown as Schema
			schema.properties.menu!.properties.probeDeep = { type: 'boolean' } as unknown as Schema
		})
		expect(missingNames(changed).sort()).toEqual([
			'site-files: menu.probeDeep',
			'site-files: probe',
		])
	})

	it('fails the gate on an undescribed name, naming it with its page', async () => {
		const changed = withSiteFile('site.yaml', (schema) => {
			schema.properties.probe = { type: 'string' } as unknown as Schema
		})
		const paths = docsPaths()
		const { problems } = await docsProblems(changed, paths)
		expect(problems).toContain(
			`site-files: probe has no description (${paths.reference}/site-yaml.md)`,
		)
	}, 120_000)

	it('reports a top-level field of a core-written file but not a nested one', () => {
		const changed = withSiteFile('site.lock.yaml', (schema) => {
			schema.properties.probe = { type: 'string' } as unknown as Schema
			schema.properties.collections!.properties.probeNested = {
				type: 'integer',
			} as unknown as Schema
		})
		expect(missingNames(changed)).toEqual(['site-files: site.lock.yaml: probe'])
	})

	it('reports a token that no entry of the token map covers', () => {
		const changed = structuredClone(snapshot)
		;(changed.tokens as Record<string, string>)['--probe-token'] = 'optional'
		expect(missingNames(changed)).toEqual(['tokens: --probe-token'])
	})

	it('reports an environment variable without a declaration', () => {
		const changed = structuredClone(snapshot)
		;(changed.env as string[]).push('PROBE_VARIABLE')
		expect(missingNames(changed)).toEqual(['env: PROBE_VARIABLE'])
	})

	it('reports a row and a required section of any page', () => {
		const page: Page = {
			surface: 'cli',
			file: 'cli.md',
			title: 'Commands',
			intro: '',
			sections: [
				{
					title: 'Options',
					description: undefined,
					required: true,
					notes: [],
					columns: [],
					rows: [
						{
							name: '--probe',
							anchor: 'option-probe',
							cells: [],
							description: ' ',
							required: true,
						},
					],
				},
			],
		}
		expect(missingDescriptions([page]).map(({ name }) => name)).toEqual(['Options', '--probe'])
	})
})

describe('the token map', () => {
	it('names a token covered by two entries and an entry that covers none', () => {
		expect(
			tokenCoverage(['--probe-a'], {
				'--probe-*': 'Prefix.',
				'--probe-a': 'Exact.',
				'--unused': 'None.',
			}).problems,
		).toEqual([
			'--probe-a is covered by more than one entry: --probe-*, --probe-a',
			'the entry --unused covers no token',
		])
	})
})

describe('the commands of migrate-wp', () => {
	it('have a page of the reference with every subcommand of the registry', () => {
		const page = collectReference(snapshot).pages.find(
			(candidate) => candidate.file === MIGRATE_WP_PAGE,
		)!
		const names = page.sections[0]!.rows.map((row) => row.name)
		expect(names.length).toBeGreaterThanOrEqual(10)
		expect(names).toEqual(
			MIGRATE_WP_CLI.commands.map(({ name }) => `${MIGRATE_WP_CLI.bin} ${name}`),
		)
		expect(missingDescriptions([page])).toEqual([])
	})

	it('name an option without a description', () => {
		const descriptions = Object.fromEntries(
			Object.entries(MIGRATE_WP_CLI.descriptions).filter(([name]) => name !== '--wxr'),
		)
		const page = migrateWpCliPage({ ...MIGRATE_WP_CLI, descriptions })
		expect(missingDescriptions([page])).toEqual([
			{ surface: 'cli', page: MIGRATE_WP_PAGE, name: 'Options: --wxr' },
		])
	})
})

describe('the generated reference on disk', () => {
	const generated = new Map([['docs/reference/a.md', 'fresh\n']])

	it('names a page that differs from the generator output and a page it does not write', () => {
		const disk: Record<string, string> = {
			'docs/reference/a.md': 'stale\n',
			'docs/reference/old.md': 'x\n',
		}
		expect(
			staleFiles(generated, (file) => disk[file], [
				'docs/reference/a.md',
				'docs/reference/old.md',
			]),
		).toEqual(['docs/reference/a.md', 'docs/reference/old.md'])
	})

	it('passes a page equal to the generator output', () => {
		expect(staleFiles(generated, () => 'fresh\n', ['docs/reference/a.md'])).toEqual([])
	})
})

describe('a surface without a page', () => {
	it('is named', () => {
		const { pages } = collectReference(snapshot)
		expect(missingPages(pages, [...SURFACES, 'probe-surface'])).toEqual(['probe-surface'])
		expect(missingPages(pages.filter((page) => page.surface !== 'env'))).toEqual(['env'])
	})
})

describe('the README', () => {
	it('fails a reference section and lists the allowed headings', () => {
		const problems = readmeHeadingProblems('# Core\n\n## Installation\n\n## Commands\n')
		expect(problems).toHaveLength(1)
		expect(problems[0]).toContain(`${CORE_README}: section "## Commands"`)
		expect(problems[0]).toContain('"Installation", "A minimal site"')
	})

	it('ignores a heading inside a code fence', () => {
		expect(readmeHeadingProblems('## Installation\n\n```md\n## Commands\n```\n')).toEqual([])
	})
})

describe('relative links', () => {
	const files: Record<string, string> = {
		'docs/guide.md': '# Guide\n\n## The lock\n',
		'docs/reference/cli.md': '| <a id="init"></a>`init` |\n',
	}
	const read = (file: string) => files[file]

	it('resolve to a file and to a heading or an explicit anchor', () => {
		const text =
			'[a](guide.md#the-lock) [b](reference/cli.md#init) [c](#here) [d](https://example.com/x)\n\n## Here\n'
		expect(linkProblems('docs/index.md', text, (file) => read(file) ?? text, 'docs')).toEqual(
			[],
		)
	})

	it('names a missing file and a missing anchor', () => {
		expect(
			linkProblems('docs/index.md', '[a](missing.md) [b](guide.md#the-loc)', read, 'docs'),
		).toEqual([
			'docs/index.md: missing.md does not resolve (docs/missing.md)',
			'docs/index.md: guide.md#the-loc names no anchor of docs/guide.md',
		])
	})

	it('skips a link inside a code fence', () => {
		expect(
			linkProblems('docs/index.md', '```md\n[a](missing.md)\n```\n', read, 'docs'),
		).toEqual([])
	})

	it('names a link that leaves the package, even to a file that exists', () => {
		expect(linkProblems('pkg/README.md', '[u](../UPGRADING.md)', () => 'text', 'pkg')).toEqual([
			'pkg/README.md: ../UPGRADING.md leaves pkg (UPGRADING.md); link it by URL',
		])
	})
})

// the scripts as `pnpm docs:reference` and `pnpm check:api-docs` run them, on a package directory of
// their own
describe('the docs scripts', () => {
	const REPO = path.resolve(import.meta.dirname, '..')
	const dir = mkdtempSync(path.join(tmpdir(), 'api-docs-'))
	const page = path.join(dir, 'docs', 'reference', 'cli.md')
	const migrateWpPage = path.join(dir, 'docs', 'reference', MIGRATE_WP_PAGE)
	const run = (script: string) =>
		spawnSync(
			process.execPath,
			['--experimental-strip-types', `scripts/${script}.ts`, '--dir', dir],
			{ cwd: REPO, encoding: 'utf8' },
		)

	beforeAll(() => {
		mkdirSync(path.join(dir, 'docs', 'reference'), { recursive: true })
		writeFileSync(
			path.join(dir, 'README.md'),
			'# Core\n\n## Documentation\n\nSee [the docs](docs/README.md).\n',
		)
		writeFileSync(
			path.join(dir, 'docs', 'README.md'),
			'# Docs\n\n- [Commands](reference/cli.md#init)\n',
		)
		writeFileSync(path.join(dir, 'docs', 'reference', 'notes.txt'), 'kept\n')
	})
	afterAll(() => rmSync(dir, { recursive: true, force: true }))

	it('writes the reference, after which the gate passes', () => {
		expect(run('docs-reference').status).toBe(0)
		const gate = run('check-api-docs')
		expect(gate.stderr).toBe('')
		expect(gate.status).toBe(0)
	}, 120_000)

	it('fails on a stale page, naming it, until the reference is written again', () => {
		writeFileSync(page, `${readFileSync(page, 'utf8')}\nedited\n`)
		const stale = run('check-api-docs')
		expect(stale.status).toBe(1)
		expect(stale.stderr).toContain(
			`${page.split(path.sep).join('/')} is not what the generator writes`,
		)
		expect(run('docs-reference').status).toBe(0)
		expect(readFileSync(page, 'utf8')).not.toContain('edited')
		expect(run('check-api-docs').status).toBe(0)
	}, 120_000)

	it('fails on a stale page of the migrate-wp commands, naming it', () => {
		const fresh = readFileSync(migrateWpPage, 'utf8')
		expect(fresh).toContain('astrum-scena-migrate-wp import')
		writeFileSync(migrateWpPage, fresh.replace('astrum-scena-migrate-wp import', 'x'))
		const stale = run('check-api-docs')
		expect(stale.status).toBe(1)
		expect(stale.stderr).toContain(
			`${migrateWpPage.split(path.sep).join('/')} is not what the generator writes`,
		)
		expect(run('docs-reference').status).toBe(0)
	}, 120_000)

	it('keeps a file of the reference directory it did not write', () => {
		expect(readFileSync(path.join(dir, 'docs', 'reference', 'notes.txt'), 'utf8')).toBe(
			'kept\n',
		)
	})

	it('fails without the README', () => {
		rmSync(path.join(dir, 'README.md'))
		const gate = run('check-api-docs')
		expect(gate.status).toBe(1)
		expect(gate.stderr).toContain('README.md: missing')
	}, 120_000)
})
