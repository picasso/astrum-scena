import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { writeMigrationSite } from '../../__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	writeSite,
} from '../../__fixtures__/wordpress/dump.ts'
import { CORPUS_FILE } from '../../legacy-corpus.ts'
import { DATA_FILE, LEGACY_DIR, NORMALIZED_DIR, REPORT_FILE } from '../../paths.ts'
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
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const reviewPath = (reportsDir = DEFAULT_MIGRATION.reportsDir) =>
	path.join(root, reportsDir, REPORT_FILE.contentReview)

// the contract publishes what the import owns, so the decisions are checked after it
async function importedSite(migration = DEFAULT_MIGRATION) {
	await writeMigrationSite(workspace, root, migration)
	expect((await run('import')).code).toBe(0)
}

describe('decisions:review and decisions:check', () => {
	it('renders the review and passes the check over a consistent contract', async () => {
		await importedSite()
		const review = await run('decisions:review')
		expect(review.err).toBe('')
		expect(review.code).toBe(0)
		const markdown = await readFile(reviewPath(), 'utf8')
		expect(markdown).toContain('astrum-scena-migrate-wp decisions:review')
		expect(markdown).toContain('`wp:page:1003`')
		expect(markdown).toContain(DATA_FILE.decisions)

		const check = await run('decisions:check')
		expect(check.err).toBe('')
		expect(check.code).toBe(0)
		expect(check.out).toContain('decisions:check OK')
		expect(check.out).toContain('coverage: 3/7/2/3')
		expect(check.out).toContain('masters:  4 matched + 34 extra')
	})

	it('fails the check when the review no longer matches the contract', async () => {
		await importedSite()
		expect((await run('decisions:review')).code).toBe(0)
		const decisionsFile = path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		await writeFile(
			decisionsFile,
			(await readFile(decisionsFile, 'utf8')).replace(
				'reason: a folder-only photo',
				'reason: a photo kept only in a media folder',
			),
		)
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain('differs from the contract')
		expect(check.err).toContain('astrum-scena-migrate-wp decisions:review')
	})

	it('fails the check on a missing review', async () => {
		await importedSite()
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain(
			`${DEFAULT_MIGRATION.reportsDir}/${REPORT_FILE.contentReview} is missing`,
		)
	})

	it('fails on an open blocking item and on a legacy ID the corpus lacks', async () => {
		await importedSite()
		const decisionsFile = path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		const contract = await readFile(decisionsFile, 'utf8')
		await writeFile(
			decisionsFile,
			contract.replace(
				'reason: a folder-only photo',
				'reason: a folder-only photo\n      reviewItems: [confirm the folder]',
			),
		)
		const blocking = await run('decisions:check')
		expect(blocking.code).toBe(1)
		expect(blocking.err).toContain('unresolved blocking review item')

		await writeFile(decisionsFile, contract.replace('wp:attachment:1105', 'wp:attachment:1199'))
		const unknown = await run('decisions:check')
		expect(unknown.code).toBe(1)
		expect(unknown.err).toContain('unknown legacy ID "wp:attachment:1199"')
		expect(unknown.err).toContain('missing disposition for legacy ID "wp:attachment:1105"')
		expect((await run('decisions:review')).code).toBe(1)
	})

	it('reads and writes under its own migration layout', async () => {
		const migration = { dataDir: 'data/wp', reportsDir: 'reports/wp' }
		await importedSite(migration)
		expect((await run('decisions:review')).code).toBe(0)
		expect(existsSync(reviewPath('reports/wp'))).toBe(true)
		expect((await run('decisions:check')).code).toBe(0)
	})

	it('fails without a migration section and writes nothing', async () => {
		await writeSite(root)
		for (const command of ['decisions:review', 'decisions:check']) {
			const result = await run(command)
			expect(result.code).toBe(1)
			expect(result.err).toContain('`migration:`')
		}
		expect(await readdir(root)).toEqual(['site.lock.yaml'])
	})
})

describe('inline images of a document', () => {
	it('fails the check until documentMedia covers them', async () => {
		await importedSite()
		const corpus = path.join(
			root,
			DEFAULT_MIGRATION.dataDir,
			LEGACY_DIR,
			NORMALIZED_DIR,
			CORPUS_FILE.articles,
		)
		await writeFile(
			corpus,
			(await readFile(corpus, 'utf8')).replace(
				'Запись блога.',
				'Запись блога. <img class=\\"wp-image-1107\\" src=\\"salt-02.jpg\\" />',
			),
		)
		expect((await run('decisions:review')).code).toBe(1)
		const uncovered = await run('decisions:check')
		expect(uncovered.code).toBe(1)
		expect(uncovered.err).toContain(
			'documentMedia: missing disposition for legacy ID "wp:article:1030" (inline images 1107)',
		)

		const decisionsFile = path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		await writeFile(
			decisionsFile,
			(await readFile(decisionsFile, 'utf8')).replace(
				'documentMedia: []',
				'documentMedia:\n    - legacyId: wp:article:1030\n      inProseAttachmentIds: [1107]\n      disposition: defer\n      reason: the inline photo returns with the course',
			),
		)
		expect((await run('decisions:review')).code).toBe(0)
		expect(await readFile(reviewPath(), 'utf8')).toMatch(
			/\| wp:article:1030 +\| defer +\| — +\| 1107 +\| the inline photo returns with the course \|/,
		)
		const covered = await run('decisions:check')
		expect(covered.err).toBe('')
		expect(covered.code).toBe(0)
	})
})
