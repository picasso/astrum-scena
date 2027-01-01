import { existsSync } from 'node:fs'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { writeMigrationSite } from '../../__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	sourceText,
	SQL_PATH,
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
		env: {},
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const reviewPath = (reportsDir = DEFAULT_MIGRATION.reportsDir) =>
	path.join(root, reportsDir, REPORT_FILE.contentReview)

describe('decisions:review and decisions:check', () => {
	it('renders the review and passes the check before the first import', async () => {
		await writeMigrationSite(workspace, root)
		expect(existsSync(path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership))).toBe(
			false,
		)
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
		expect(check.out).toContain('masters:  4 matched + 5 extra')
		expect(check.out).toContain('published: 5')
	})

	it('passes the same check after the import', async () => {
		await writeMigrationSite(workspace, root)
		expect((await run('decisions:review')).code).toBe(0)
		const before = await run('decisions:check')
		expect((await run('import')).code).toBe(0)
		expect(await run('decisions:check')).toEqual(before)
		expect(before.code).toBe(0)
	})

	it('never reads the ownership sidecar', async () => {
		await writeMigrationSite(workspace, root)
		const commands = async () => [await run('decisions:review'), await run('decisions:check')]
		const without = await commands()
		expect(without.map(({ code }) => code)).toEqual([0, 0])
		await writeFile(
			path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership),
			'{ not a sidecar',
		)
		expect(await commands()).toEqual(without)
	})

	it('fails the check when the review no longer matches the contract', async () => {
		await writeMigrationSite(workspace, root)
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
		await writeMigrationSite(workspace, root)
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain(
			`${DEFAULT_MIGRATION.reportsDir}/${REPORT_FILE.contentReview} is missing`,
		)
	})

	it('fails on an open blocking item and on a legacy ID the corpus lacks', async () => {
		await writeMigrationSite(workspace, root)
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

	it('names the imported photos nothing imported shows, and is silent without them', async () => {
		await writeMigrationSite(workspace, root)
		const decisionsFile = path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		const contract = await readFile(decisionsFile, 'utf8')
		expect((await run('decisions:review')).code).toBe(0)
		const check = await run('decisions:check')
		expect(check.code).toBe(0)
		// the photos of the excluded harbor album
		expect(check.out).toContain(
			'not shown: 2 imported photos no imported album or document shows: wp:attachment:1101, wp:attachment:1102',
		)
		await writeFile(
			decisionsFile,
			contract.replace(
				/action: import\n(\s+)canonical: \{ collection: photos, id: harbor-\w+ \}/g,
				'action: exclude',
			),
		)
		expect((await run('decisions:review')).code).toBe(0)
		const clean = await run('decisions:check')
		expect(clean.code).toBe(0)
		expect(clean.out).not.toContain('not shown')
	})

	it('fails on an album category the site does not have, naming both', async () => {
		await writeMigrationSite(workspace, root)
		await run('decisions:review')
		expect((await run('decisions:check')).code).toBe(0)
		await writeFile(
			path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.albumEditorial),
			'version: 1\nalbums:\n  - { id: salt-flats, category: nowhere }\n',
		)
		const result = await run('decisions:check')
		expect(result.code).toBe(1)
		expect(result.err).toContain(
			'album "salt-flats": album-editorial.yaml gives it the category "nowhere", which the site does not have',
		)
		await writeFile(
			path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.albumEditorial),
			'version: 1\nalbums: []\n',
		)
		const missing = await run('decisions:check')
		expect(missing.code).toBe(1)
		expect(missing.err).toContain('album "salt-flats" has no category')
	})

	it('leaves out a page the dump keeps behind a password, with a question', async () => {
		const dump = await readFile(SQL_PATH, 'utf8')
		const open = "'publish','closed','closed','','about'"
		expect(dump).toContain(open)
		await writeMigrationSite(workspace, root, DEFAULT_MIGRATION, 'bilingual', {
			sql: dump.replace(open, "'publish','closed','closed','secret','about'"),
			source: await sourceText(),
		})
		const file = path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		await rm(file)
		expect((await run('decisions:draft')).code).toBe(0)
		const contract = parse(await readFile(file, 'utf8')) as {
			pages: { legacyId: string; action: string; reviewItems?: string[] }[]
		}
		expect(contract.pages.find((page) => page.legacyId === 'wp:page:1003')).toMatchObject({
			action: 'exclude',
			reviewItems: [expect.stringContaining('behind a password')],
		})
	})

	it('names an article marked not-needed whose translation repeats the reference text', async () => {
		await writeMigrationSite(workspace, root)
		const data = path.join(root, DEFAULT_MIGRATION.dataDir)
		const articles = path.join(data, LEGACY_DIR, NORMALIZED_DIR, CORPUS_FILE.articles)
		await writeFile(
			articles,
			(await readFile(articles, 'utf8')).replace('A blog post.', 'Запись блога.'),
		)
		const decisionsFile = path.join(data, DATA_FILE.decisions)
		await writeFile(
			decisionsFile,
			(await readFile(decisionsFile, 'utf8')).replace(
				/(archive course\n\s+)translationAction: translate/,
				'$1translationAction: not-needed\n      provenance: { source: owner-review }',
			),
		)
		const check = await run('decisions:check')
		expect(check.code).toBe(1)
		expect(check.err).toContain(
			'not-needed article "wp:article:1030" has no genuine standalone en body',
		)
	})

	it('drafts again after a failed reconciliation, which leaves no file', async () => {
		await writeMigrationSite(workspace, root)
		const data = path.join(root, DEFAULT_MIGRATION.dataDir)
		await rm(path.join(data, DATA_FILE.decisions))
		const files = await readdir(data)
		const registry = path.join(root, 'data/images/masters.jsonl')
		const rows = await readFile(registry, 'utf8')
		await writeFile(registry, 'not a registry\n')
		expect((await run('decisions:draft')).code).toBe(1)
		expect(await readdir(data)).toEqual(files)
		await writeFile(registry, rows)
		expect((await run('decisions:draft')).code).toBe(0)
		expect(await readdir(data)).toEqual([...files, DATA_FILE.decisions].sort())
	})

	it('reads and writes under its own migration layout', async () => {
		const migration = { dataDir: 'data/wp', reportsDir: 'reports/wp' }
		await writeMigrationSite(workspace, root, migration)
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

describe('galleries of a document', () => {
	it('fails the check and the import until documentMedia lists the folder and tag photos', async () => {
		const body = 'A blog post.'
		const dump = await readFile(SQL_PATH, 'utf8')
		expect(dump).toContain(body)
		// folder 301 holds photo 1103, photo 1102 carries the tag
		const sql = dump.replace(
			body,
			`${body}\\n[gallery albums=\\"301\\"]\\n[gallery tag=\\"dusk\\"]`,
		)
		await writeMigrationSite(workspace, root, DEFAULT_MIGRATION, 'bilingual', {
			sql,
			source: await sourceText(),
		})
		const decisionsFile = path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		const contract = await readFile(decisionsFile, 'utf8')
		const list = (ids: string) =>
			writeFile(
				decisionsFile,
				contract.replace(
					'documentMedia: []',
					`documentMedia:\n    - legacyId: wp:article:1030\n      galleryAttachmentIds: [${ids}]\n      disposition: defer\n      reason: the galleries return with the course`,
				),
			)
		for (const id of ['1102', '1103']) {
			await list(id)
			for (const command of ['decisions:check', 'import']) {
				const result = await run(command)
				expect(result.code).toBe(1)
				expect(result.err).toContain(
					`documentMedia "wp:article:1030" galleryAttachmentIds [${id}] disagree with the normalized galleries [1102, 1103]`,
				)
			}
		}
		await list('1102, 1103')
		for (const command of ['decisions:review', 'decisions:check']) {
			const result = await run(command)
			expect(result.err).toBe('')
			expect(result.code).toBe(0)
		}
	})
})

describe('inline images of a document', () => {
	it('fails the check until documentMedia covers them', async () => {
		await writeMigrationSite(workspace, root)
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
