import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

import { type Migration, writeMigrationSite } from '../../__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	writeSite,
} from '../../__fixtures__/wordpress/dump.ts'
import { CORPUS_FILE } from '../../legacy-corpus.ts'
import { DATA_FILE, LEGACY_DIR, NORMALIZED_DIR, REPORT_FILE } from '../../paths.ts'
import { parseTranslations } from '../../translations.ts'
import { runCli } from '../run.ts'

let workspace: string
let root: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
})

afterEach(() => removeDir(workspace))

async function run(...args: string[]) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli([...args, '--root', root], {
		cwd: workspace,
		env: {},
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const sitePath = (...segments: string[]) => path.join(root, ...segments)
const reviewPath = (reportsDir = DEFAULT_MIGRATION.reportsDir) =>
	sitePath(reportsDir, REPORT_FILE.translationReview)
const contractPath = () => sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.translations)

async function reviewedSite(migration: Migration = DEFAULT_MIGRATION) {
	await writeMigrationSite(workspace, root, migration)
	const review = await run('translations:review')
	expect(review.err).toBe('')
	expect(review.code).toBe(0)
}

// an errata edit of the RU side of the approved `field-notes` source
async function editRuSource() {
	const corpus = sitePath(
		DEFAULT_MIGRATION.dataDir,
		LEGACY_DIR,
		NORMALIZED_DIR,
		CORPUS_FILE.articles,
	)
	await writeFile(
		corpus,
		(await readFile(corpus, 'utf8')).replaceAll('Первый абзац', 'Новый первый абзац'),
	)
}

async function digestOf(key: string): Promise<string> {
	const contract = parseTranslations(parseYaml(await readFile(contractPath(), 'utf8')), {
		locales: ['en', 'ru'],
		referenceLocale: 'ru',
	})
	return contract.translations.find((entry) => entry.key === key)!.sourceDigest
}

describe('translations:review and translations:check', () => {
	it('renders the review and passes the check over a consistent contract', async () => {
		await reviewedSite()
		const markdown = await readFile(reviewPath(), 'utf8')
		expect(markdown).toContain('`field-notes`')
		expect(markdown).toContain('`first-snow`')
		expect(markdown).toContain(DATA_FILE.translations)

		const check = await run('translations:check')
		expect(check.err).toBe('')
		expect(check.code).toBe(0)
		expect(check.out).toContain('translations:check OK')
		expect(check.out).toContain('approved: 1/2')
	})

	it('fails the check on a missing review', async () => {
		await writeMigrationSite(workspace, root)
		const check = await run('translations:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain(
			`${DEFAULT_MIGRATION.reportsDir}/${REPORT_FILE.translationReview} is missing`,
		)
		expect(check.err).toContain('astrum-scena-migrate-wp translations:review')
	})

	it('fails the check when the review no longer matches the contract', async () => {
		await reviewedSite()
		await writeFile(
			contractPath(),
			(await readFile(contractPath(), 'utf8')).replace(
				'Two paragraphs from the field.',
				'Two paragraphs.',
			),
		)
		const check = await run('translations:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain('differs from the contract')
	})

	it('renders a translation whose RU source changed as stale and fails the check on it', async () => {
		await reviewedSite()
		await editRuSource()
		const review = await run('translations:review')
		expect(review.code).toBe(0)
		expect(review.out).toContain('translations:review OK')
		expect(review.err).toMatch(/WARN: .*stale/)
		expect(review.err).toMatch(/"field-notes": sourceDigest is stale/)
		expect(review.err).toMatch(/The owner reads each again .* only then run .*refresh-digest/)
		expect(review.err).not.toContain('first-snow')
		const sections = (await readFile(reviewPath(), 'utf8')).split('\n### ')
		const section = (key: string) => sections.find((part) => part.startsWith(`\`${key}\``))!
		expect(section('field-notes')).toMatch(/\*\*stale\*\*/)
		expect(section('first-snow')).not.toMatch(/\*\*stale\*\*/)

		const check = await run('translations:check')
		expect(check.code).toBe(1)
		expect(check.err).toMatch(/"field-notes": sourceDigest is stale/)
	})

	it('still refuses to render over another reconciliation error', async () => {
		await writeMigrationSite(workspace, root)
		await writeFile(
			contractPath(),
			(await readFile(contractPath(), 'utf8')).replace('key: first-snow', 'key: ghost'),
		)
		const review = await run('translations:review')
		expect(review.code).toBe(1)
		expect(review.err).toContain('reconciliation errors, so its review would mislead')
		expect(review.err).toContain('"ghost" is not in the decision translate-set')
		expect(existsSync(reviewPath())).toBe(false)
	})

	it('reads and writes under its own migration layout', async () => {
		const migration = { dataDir: 'data/wp', reportsDir: 'reports/wp' }
		await reviewedSite(migration)
		expect(existsSync(reviewPath('reports/wp'))).toBe(true)
		expect(existsSync(sitePath(DEFAULT_MIGRATION.reportsDir))).toBe(false)
		expect((await run('translations:check')).code).toBe(0)
	})

	it('fails without a migration section and writes nothing', async () => {
		await writeSite(root)
		for (const args of [
			['translations:review'],
			['translations:check'],
			['translations:refresh-digest', '--key', 'field-notes'],
		]) {
			const result = await run(...args)
			expect(result.code).toBe(1)
			expect(result.err).toContain('`migration:`')
		}
		expect(await readdir(root)).toEqual(['site.lock.yaml'])
	})
})

describe('translations:refresh-digest', () => {
	it('needs a key', async () => {
		await writeMigrationSite(workspace, root)
		const result = await run('translations:refresh-digest')
		expect(result.code).toBe(2)
		expect(result.err).toContain('--key')
	})

	it('fails on a key the contract lacks', async () => {
		await writeMigrationSite(workspace, root)
		const result = await run('translations:refresh-digest', '--key', 'ghost')
		expect(result.code).toBe(1)
		expect(result.err).toContain('"ghost" not found')
	})

	it('leaves a current digest alone', async () => {
		await writeMigrationSite(workspace, root)
		const before = await readFile(contractPath(), 'utf8')
		const result = await run('translations:refresh-digest', '--key', 'field-notes')
		expect(result.code).toBe(0)
		expect(result.out).toContain('already current')
		expect(await readFile(contractPath(), 'utf8')).toBe(before)
	})

	// the errata order: the importer rejects a stale approved digest, so the digest is refreshed, the
	// owner approves the text again and the contract is checked before the import
	it('returns the translation to draft, and the import takes it once it is approved again', async () => {
		await writeMigrationSite(workspace, root)
		await editRuSource()
		const stale = await digestOf('field-notes')
		const draftDigest = await digestOf('first-snow')

		const rejected = await run('import')
		expect(rejected.code).toBe(1)
		expect(rejected.err).toMatch(/"field-notes": sourceDigest is stale/)
		expect(existsSync(sitePath('src/content/articles'))).toBe(false)

		const refresh = await run('translations:refresh-digest', '--key', 'field-notes')
		expect(refresh.err).toBe('')
		expect(refresh.code).toBe(0)
		expect(refresh.out).toContain(stale)
		expect(refresh.out).toContain('the translation is a draft again')
		expect(await digestOf('field-notes')).not.toBe(stale)
		expect(await digestOf('first-snow')).toBe(draftDigest)
		expect(await readFile(contractPath(), 'utf8')).toContain(
			'# the digests are those of the RU bodies',
		)

		const english = () => readFile(sitePath('src/content/articles/field-notes.en.md'), 'utf8')
		const approvedText = 'The first paragraph, then the second one.'
		expect((await run('import')).code).toBe(0)
		expect(await english()).not.toContain(approvedText)
		const contract = await readFile(contractPath(), 'utf8')
		expect(contract.match(/status: draft\n\s+reviewedByOwner: false/g)).not.toBeNull()
		await writeFile(
			contractPath(),
			contract.replace(
				/status: draft(\n\s+)reviewedByOwner: false/,
				'status: approved$1reviewedByOwner: true',
			),
		)

		expect((await run('translations:review')).code).toBe(0)
		expect((await run('translations:check')).code).toBe(0)
		const imported = await run('import', '--bootstrap')
		expect(imported.err).toBe('')
		expect(imported.code).toBe(0)
		expect(
			await readFile(sitePath('src/content/articles/field-notes.ru.md'), 'utf8'),
		).toContain('Новый первый абзац')
		expect(await english()).toContain(approvedText)
	})
})
