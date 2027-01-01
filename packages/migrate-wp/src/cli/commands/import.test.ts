import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse, stringify } from 'yaml'

import { type Migration, writeMigrationSite } from '../../__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	SITE_LOCK,
	writeSite,
} from '../../__fixtures__/wordpress/dump.ts'
import { CORPUS_FILE } from '../../legacy-corpus.ts'
import { DATA_FILE, LEGACY_DIR, NORMALIZED_DIR, REPORT_FILE } from '../../paths.ts'
import { SOURCE_MANIFEST } from '../../source-config-digest.ts'
import {
	CLOSED_PHASE,
	COMMANDS,
	LOCK_REMOVED,
	PENDING_TRANSACTION,
	ROLLED_BACK,
	runCli,
} from '../run.ts'
import { IMPORT_CACHE_DIR, runImport } from './import.ts'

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
const read = (...segments: string[]) => readFile(sitePath(...segments), 'utf8')

async function bootstrap(migration: Migration = DEFAULT_MIGRATION) {
	await writeMigrationSite(workspace, root, migration)
	const result = await run('import')
	expect(result.err).toBe('')
	expect(result.code).toBe(0)
	return result
}

// a value for each required option of a command, so the command line parses
const requiredOptions = (name: string): string[] =>
	COMMANDS.find((spec) => spec.name === name)!.required.flatMap((option) => [option, 'x'])

// every file under the directory, as paths relative to the site root with their bytes
async function snapshotTree(...segments: string[]): Promise<Map<string, string>> {
	const entries = await readdir(sitePath(...segments), { recursive: true, withFileTypes: true })
	const files = new Map<string, string>()
	for (const entry of entries) {
		if (!entry.isFile()) continue
		const file = path.join(entry.parentPath, entry.name)
		files.set(path.relative(root, file), await readFile(file, 'utf8'))
	}
	return files
}

describe('the draft photos of a published album', () => {
	const decisionsPath = () => sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
	const NOTICE = 'published album "salt-flats" is built without its draft photos: salt-crust'

	async function makeDraft(photo: string): Promise<void> {
		await writeMigrationSite(workspace, root)
		const contract = parse(await readFile(decisionsPath(), 'utf8')) as {
			attachments: Record<string, unknown>[]
			ownerDecisions: { publishedSubset: string[] }
		}
		for (const entry of contract.attachments) {
			if ((entry.canonical as { id?: string } | undefined)?.id !== photo) continue
			delete entry.publicationIntent
			delete entry.publicationStage
			delete entry.provenance
		}
		const subset = contract.ownerDecisions.publishedSubset
		contract.ownerDecisions.publishedSubset = subset.filter((id) => id !== photo)
		await writeFile(decisionsPath(), stringify(contract))
		await run('decisions:review')
	}

	it('are named by the check and the import, which writes the album', async () => {
		await makeDraft('salt-crust')
		expect(await run('decisions:check')).toMatchObject({
			code: 0,
			err: `decisions:check WARN: ${NOTICE}`,
		})
		const warned = { code: 0, err: `import WARN: ${NOTICE}` }
		expect(await run('import')).toMatchObject(warned)
		expect(await run('import', '--check')).toMatchObject(warned)
		const album = parse(await read('src/content/albums/salt-flats.yaml')) as object
		expect(album).toMatchObject({
			status: 'published',
			photoIds: ['salt-dawn', 'salt-crust'],
		})
		expect(await read('src/content/photos/salt-crust.yaml')).toContain('status: draft')
	})

	it('are named by the check in working mode too', async () => {
		await makeDraft('salt-crust')
		expect((await run('import')).code).toBe(0)
		const edited = sitePath('src/content/articles/field-notes.en.md')
		await writeFile(edited, `${await readFile(edited, 'utf8')}\nAn owner paragraph.\n`)
		const result = await run('import', '--check')
		expect(result).toMatchObject({ code: 0, err: `import WARN: ${NOTICE}` })
		expect(result.out).toContain('working mode (ADR-0012)')
	})

	it('stop both when one of them is the cover, with no notice beside the error', async () => {
		await makeDraft('salt-dawn')
		for (const command of ['decisions:check', 'import']) {
			const result = await run(command)
			expect(result.code).toBe(1)
			expect(result.err).toContain('with the draft photo salt-dawn as its cover')
			expect(result.err).not.toContain('WARN')
		}
	})
})

describe('import', () => {
	it('bootstraps src/content, the ownership sidecar and the import report', async () => {
		const result = await bootstrap()
		expect(result.out).toMatch(/import: published generation [0-9a-f]{64}/)

		expect((await readdir(sitePath('src/content/albums'))).sort()).toEqual(['salt-flats.yaml'])
		expect((await readdir(sitePath('src/content/photos'))).sort()).toEqual([
			'harbor-lighthouse.yaml',
			'harbor-pier.yaml',
			'salt-crust.yaml',
			'salt-dawn.yaml',
		])
		expect((await readdir(sitePath('src/content/courses'))).sort()).toEqual([
			'first-snow.en.md',
			'first-snow.ru.md',
		])
		// the approved translation replaced the legacy English
		expect(await read('src/content/articles/field-notes.en.md')).toContain(
			'The first paragraph, then the second one.',
		)
		// the album and its photos are published by intent, carrying the publication input's editorial
		const album = await read('src/content/albums/salt-flats.yaml')
		expect(album).toContain('status: published')
		expect(album).toContain('A white plain at first light.')
		expect(await read('src/content/photos/harbor-pier.yaml')).toContain('status: draft')

		const ownership = JSON.parse(
			await read(DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership),
		) as { files: { path: string; sourceKey: string }[] }
		const owned = ownership.files.map((file) => file.path)
		expect(owned).toContain('src/content/albums/salt-flats.yaml')
		expect(owned).toContain(`${DEFAULT_MIGRATION.reportsDir}/${REPORT_FILE.importReport}`)
		expect(owned).toContain(`${DEFAULT_MIGRATION.dataDir}/${DATA_FILE.importReport}`)
		expect(
			ownership.files.find((file) => file.path.endsWith('first-snow.ru.md'))?.sourceKey,
		).toBe('wp:article:1030:ru')
		const report = await read(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.importReport)
		expect(report).toContain('# Отчёт импорта')
		expect(report).toContain('astrum-scena-migrate-wp import')
		// the run leaves no lock or journal behind
		expect(existsSync(sitePath('.cache/content-import/lock'))).toBe(false)
		expect(existsSync(sitePath('.cache/content-import/journal.json'))).toBe(false)
	})

	it('refuses to bootstrap over a file it does not own', async () => {
		await writeMigrationSite(workspace, root)
		await mkdir(sitePath('src/content/albums'), { recursive: true })
		await writeFile(sitePath('src/content/albums/salt-flats.yaml'), 'foreign: true\n')
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toContain(
			'Refusing to bootstrap over unowned file: src/content/albums/salt-flats.yaml',
		)
		expect(existsSync(sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership))).toBe(false)
	})

	it('refuses to re-import over an existing generation without --bootstrap and writes nothing', async () => {
		await bootstrap()
		const before = await snapshotTree('.')
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toContain('Refusing to re-import over the existing import generation')
		expect(result.err).toContain('ADR-0011')
		expect(await snapshotTree('.')).toEqual(before)
	})

	it('re-imports an untouched generation with --bootstrap to the same bytes', async () => {
		await bootstrap()
		const before = await snapshotTree('src/content')
		const result = await run('import', '--bootstrap')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(await snapshotTree('src/content')).toEqual(before)
	})

	it('refuses --bootstrap over an owned file edited since the import', async () => {
		await bootstrap()
		const edited = sitePath('src/content/photos/harbor-pier.yaml')
		await writeFile(edited, `${await readFile(edited, 'utf8')}# owner edit\n`)
		const result = await run('import', '--bootstrap')
		expect(result.code).toBe(1)
		expect(result.err).toContain(
			'Manual drift detected in importer-owned file: src/content/photos/harbor-pier.yaml',
		)
		expect(await readFile(edited, 'utf8')).toContain('# owner edit')
	})

	it('--check compares the untouched tree byte for byte and passes', async () => {
		await bootstrap()
		const result = await run('import', '--check')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(result.out).toMatch(/import check: PASS \(\d+ artifacts; imported albums=1 photos=4/)
	})

	it('--check fails on a candidate that drifted from the untouched tree', async () => {
		await bootstrap()
		// the inputs change, the tree stays the import's: the projection no longer matches it
		const input = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.publicationInput)
		await writeFile(
			input,
			(await readFile(input, 'utf8')).replace(
				'A white plain at first light.',
				'A white plain.',
			),
		)
		const result = await run('import', '--check')
		expect(result.code).toBe(1)
		expect(result.err).toContain('Generated content drift: src/content/albums/salt-flats.yaml')
	})

	it('--check in working mode checks the inputs, skips the comparison and passes', async () => {
		await bootstrap()
		const edited = sitePath('src/content/articles/field-notes.en.md')
		await writeFile(edited, `${await readFile(edited, 'utf8')}\nAn owner paragraph.\n`)
		const result = await run('import', '--check')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(result.out).toContain('working mode (ADR-0012)')
		expect(result.out).toContain('src/content/articles/field-notes.en.md')
	})

	it('--check of a strict import fails on every edited or missing file, naming each', async () => {
		const strict = { ...DEFAULT_MIGRATION, strictImport: true }
		await bootstrap(strict)
		expect((await run('import', '--check')).code).toBe(0)
		const edited = 'src/content/articles/field-notes.en.md'
		const missing = 'src/content/photos/harbor-pier.yaml'
		await writeFile(sitePath(edited), `${await read(edited)}\nAn owner paragraph.\n`)
		await rm(sitePath(missing))
		const result = await run('import', '--check')
		expect(result.code).toBe(1)
		expect(result.err).toContain('2 imported file(s) are edited or missing')
		expect(result.err).toContain(edited)
		expect(result.err).toContain(missing)
	})

	it('--check in working mode still fails on broken inputs', async () => {
		await bootstrap()
		const edited = sitePath('src/content/articles/field-notes.en.md')
		await writeFile(edited, `${await readFile(edited, 'utf8')}\nAn owner paragraph.\n`)
		await writeFile(
			sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.albumEditorial),
			'version: 2\n',
		)
		const result = await run('import', '--check')
		expect(result.code).toBe(1)
		expect(result.out).not.toContain('working mode')
	})

	it('rejects an approved translation whose RU source changed, naming its key', async () => {
		await writeMigrationSite(workspace, root)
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
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toContain('Translation contract reconciliation failed')
		expect(result.err).toMatch(/field-notes.*stale|stale.*field-notes/)
		expect(existsSync(sitePath('src/content/articles'))).toBe(false)
	})

	it('reads and writes under its own migration layout', async () => {
		const migration = { dataDir: 'data/wp', reportsDir: 'reports/wp' }
		await bootstrap(migration)
		expect((await readdir(sitePath('src/content/albums'))).length).toBeGreaterThanOrEqual(1)
		expect(existsSync(sitePath('data/wp', DATA_FILE.ownership))).toBe(true)
		expect(existsSync(sitePath('data/wp', DATA_FILE.importReport))).toBe(true)
		expect(existsSync(sitePath('reports/wp', REPORT_FILE.importReport))).toBe(true)
		expect(existsSync(sitePath(DEFAULT_MIGRATION.dataDir))).toBe(false)
		expect(existsSync(sitePath(DEFAULT_MIGRATION.reportsDir))).toBe(false)
		expect((await run('import', '--check')).code).toBe(0)
	})

	it('fails without a migration section and writes nothing', async () => {
		await writeSite(root)
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toContain('`migration:`')
		expect(await readdir(root)).toEqual(['site.lock.yaml'])
	})

	it('--check takes no write options', async () => {
		await bootstrap()
		const result = await run('import', '--check', '--bootstrap')
		expect(result.code).toBe(1)
		expect(result.err).toContain('--check writes nothing')
	})
})

describe('About restore', () => {
	const RESTORE = `aboutMedia:
    legacyId: wp:page:1003
    galleries: []
    inProse:
        - ref: the portrait of the author
          legacyAttachmentId: 1106
          disposition: restore
          canonicalPhotoId: salt-dawn
          stage: current-active
          placement: { ru: ANCHOR }
          reason: the author's portrait returns to the page
          provenance: { source: owner-review }
`

	// the About page shows the photo inline, and the contract restores it before the anchor
	async function restoredSite(anchor: string) {
		await writeMigrationSite(workspace, root)
		const pages = sitePath(
			DEFAULT_MIGRATION.dataDir,
			LEGACY_DIR,
			NORMALIZED_DIR,
			CORPUS_FILE.pages,
		)
		await writeFile(
			pages,
			(await readFile(pages, 'utf8')).replace(
				'Синтетическая страница.',
				'<img class=\\"wp-image-1106\\" src=\\"salt-01.jpg\\" />\\n\\nСинтетическая страница.',
			),
		)
		const decisions = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		await writeFile(
			decisions,
			(await readFile(decisions, 'utf8')).replace(
				/aboutMedia:\n(?: {4}.*\n)+/,
				RESTORE.replace('ANCHOR', anchor),
			),
		)
	}

	it('writes the About page as MDX with the photo before the block of its anchor', async () => {
		await restoredSite('Синтетическая')
		const result = await run('import')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect((await readdir(sitePath('src/content/pages'))).sort()).toEqual([
			'about.en.mdx',
			'about.ru.mdx',
		])
		const russian = await read('src/content/pages/about.ru.mdx')
		expect(russian).toMatch(/<WrapAround imageId="salt-dawn" \/>\n\nСинтетическая страница\./)
		expect(await read('src/content/pages/about.en.mdx')).not.toContain('WrapAround')
		const report = await read(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.importReport)
		expect(report).toContain('content.en.restore')
		expect(report).not.toContain('inline image of attachment 1106 removed')
		// ownership and --check take the same path
		const check = await run('import', '--check')
		expect(check.err).toBe('')
		expect(check.code).toBe(0)
	})

	it('fails on an anchor the page lacks and writes nothing', async () => {
		await restoredSite('Нет такого текста')
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toContain(
			'Restore of salt-dawn on wp:page:1003: the ru body has no block with the anchor "Нет такого текста"',
		)
		expect(existsSync(sitePath('src/content/pages'))).toBe(false)
	})
})

describe('import transaction', () => {
	const context = () => ({
		cwd: workspace,
		env: {},
		options: { '--root': root, '--bootstrap': true } as Record<string, string | true>,
		root,
		positionals: [],
		out: () => {},
		err: () => {},
	})

	it('rolls a failed publish back to the previous generation', async () => {
		await bootstrap()
		const before = await snapshotTree('.')
		const input = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.publicationInput)
		const changedInput = (await readFile(input, 'utf8')).replace('Salt Flats', 'Salt Plains')
		await writeFile(input, changedInput)
		before.set(path.relative(root, input), changedInput)
		await expect(runImport(context(), { failAfter: 2 })).rejects.toThrow(
			'Injected publish failure after 2 files',
		)
		expect(await snapshotTree('.')).toEqual(before)
		expect(existsSync(sitePath('.cache/content-import/lock'))).toBe(false)
	})

	it('recovers an interrupted run on the next one once the lock expires', async () => {
		await bootstrap()
		const albumBefore = await read('src/content/albums/salt-flats.yaml')
		const input = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.publicationInput)
		await writeFile(input, (await readFile(input, 'utf8')).replace('Salt Flats', 'Salt Plains'))
		const inspectProcess = async (pid: number) =>
			pid === process.pid
				? { state: 'running' as const, start: 'now' }
				: { state: 'absent' as const }
		await expect(
			runImport(context(), { interruptAfter: 1, inspectProcess, leaseMs: 30_000 }),
		).rejects.toThrow('Interrupted after 1 files')
		expect(existsSync(sitePath('.cache/content-import/journal.json'))).toBe(true)

		// a live lease blocks the next run
		await expect(runImport(context(), { inspectProcess })).rejects.toThrow(
			'The import lock is active',
		)
		// an expired lease of a gone process is taken over and the transaction rolled back first
		const lockPath = sitePath('.cache/content-import/lock')
		const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Record<string, unknown>
		await writeFile(
			lockPath,
			JSON.stringify({ ...lock, pid: 999_999, heartbeatAt: '2000-01-01T00:00:00.000Z' }),
		)
		const out: string[] = []
		await runImport({ ...context(), out: (line: string) => out.push(line) }, { inspectProcess })
		expect(out).toContain('import: recovered an interrupted transaction')
		expect(await read('src/content/albums/salt-flats.yaml')).not.toBe(albumBefore)
		expect(await read('src/content/albums/salt-flats.yaml')).toContain('Salt Plains')
		expect(existsSync(sitePath('.cache/content-import/journal.json'))).toBe(false)
	})

	it('expands ownership to a newly imported entity over an untouched generation', async () => {
		await bootstrap()
		const decisionsFile = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		const decisions = await readFile(decisionsFile, 'utf8')
		await writeFile(
			decisionsFile,
			decisions.replace(
				`    - legacyId: wp:attachment:1103
      action: exclude
      reason: a folder-only photo`,
				`    - legacyId: wp:attachment:1103
      action: import
      canonical: { collection: photos, id: harbor-folder }
      reason: a folder-only photo kept as a draft`,
			),
		)
		// the photo is imported from a matched master, as decisions:check requires
		const registry = sitePath('data/images/masters.jsonl')
		await writeFile(
			registry,
			`${await readFile(registry, 'utf8')}${JSON.stringify({
				legacyId: 'wp:attachment:1103',
				masterFilename: 'harbor-03.jpg',
				masterSha256: '1103'.padEnd(64, '0'),
				status: 'matched',
			})}\n`,
		)
		const unknown = await run(
			'import',
			'--bootstrap',
			'--expand-ownership',
			'wp:attachment:9999',
		)
		expect(unknown.code).toBe(1)
		expect(unknown.err).toContain('Expansion source keys are absent from the import mapping')

		const result = await run(
			'import',
			'--bootstrap',
			'--expand-ownership',
			'wp:attachment:1103',
		)
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(existsSync(sitePath('src/content/photos/harbor-folder.yaml'))).toBe(true)
	})

	const pier = 'src/content/photos/harbor-pier.yaml'
	const renamed = 'src/content/photos/old-pier.yaml'
	const renamePier = async () => {
		const file = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		const text = await readFile(file, 'utf8')
		await writeFile(file, text.replaceAll('id: harbor-pier', 'id: old-pier'))
	}

	it('removes the untouched file of a decision that no longer imports it', async () => {
		await bootstrap()
		await renamePier()
		const result = await run('import', '--bootstrap')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(result.out).toContain(
			`import: removed 1 file(s) the decisions no longer import: ${pier}`,
		)
		expect(existsSync(sitePath(pier))).toBe(false)
		expect(existsSync(sitePath(renamed))).toBe(true)
		expect(await read(DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership)).not.toContain(pier)
		expect((await run('import', '--check')).code).toBe(0)
	})

	it('keeps an edited file no decision imports any more, and every other file', async () => {
		await bootstrap()
		await renamePier()
		await writeFile(sitePath(pier), `${await read(pier)}# by hand\n`)
		const before = await snapshotTree('src/content')
		const result = await run('import', '--bootstrap')
		expect(result.code).toBe(1)
		expect(result.err).toContain(`Manual drift detected in importer-owned file: ${pier}`)
		expect(await snapshotTree('src/content')).toEqual(before)
	})

	it('puts the removed file back when the publish fails', async () => {
		await bootstrap()
		await renamePier()
		const before = await snapshotTree('src/content')
		// the sidecar is the last written file, and the removed one follows it
		const files = JSON.parse(await read(DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership)) as {
			files: unknown[]
		}
		await expect(
			runImport(
				{
					root,
					cwd: workspace,
					env: {},
					options: { '--bootstrap': true },
					out: () => {},
					err: () => {},
				},
				{ failAfter: files.files.length + 2 },
			),
		).rejects.toThrow('Injected publish failure')
		expect(await snapshotTree('src/content')).toEqual(before)
	})

	it('refuses to give the file of one photo to another', async () => {
		await bootstrap()
		const file = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions)
		const text = await readFile(file, 'utf8')
		await writeFile(
			file,
			text
				.replace('id: harbor-pier', 'id: swapped')
				.replace('id: harbor-lighthouse', 'id: harbor-pier')
				.replace('id: swapped', 'id: harbor-lighthouse'),
		)
		const before = await snapshotTree('src/content')
		const ownership = await read(DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership)
		const result = await run('import', '--bootstrap')
		expect(result.code).toBe(1)
		expect(result.err).toMatch(/belongs to wp:attachment:110[12], and the decisions give it to/)
		expect(await snapshotTree('src/content')).toEqual(before)
		expect(await read(DEFAULT_MIGRATION.dataDir, DATA_FILE.ownership)).toBe(ownership)
	})

	it('refuses to write a new file over one it does not own', async () => {
		await bootstrap()
		await renamePier()
		await writeFile(sitePath(renamed), 'foreign: true\n')
		const result = await run('import', '--bootstrap')
		expect(result.code).toBe(1)
		expect(result.err).toContain(`Refusing to import over an unowned file: ${renamed}`)
	})
})

describe('the inputs normalize and decisions:check saw', () => {
	const dataPath = (name: keyof typeof DATA_FILE) =>
		sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE[name])
	const manifestPath = () => sitePath(DEFAULT_MIGRATION.dataDir, LEGACY_DIR, SOURCE_MANIFEST)
	const edit = async (file: string, change: (text: string) => string) =>
		writeFile(file, change(await readFile(file, 'utf8')))
	// the failure text after the `<command> FAIL: ` prefix
	const reason = (err: string) => err.slice(err.indexOf('FAIL: ') + 'FAIL: '.length)

	it('fails import, import --check and decisions:check on a source config changed since normalize', async () => {
		await bootstrap()
		await edit(dataPath('source'), (text) => text.replace('_private', '_hidden'))
		for (const args of [
			['import', '--bootstrap'],
			['import', '--check'],
			['decisions:check'],
		]) {
			const result = await run(...args)
			expect(result.code).toBe(1)
			expect(result.err).toContain('in keys: media;')
			expect(result.err).toContain('normalize')
		}
	})

	it('passes a source config whose only change is a comment', async () => {
		await bootstrap()
		await edit(dataPath('source'), (text) => `# a note of the owner\n${text}`)
		const result = await run('import', '--check')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
	})

	it('passes a change of the keys normalize never reads', async () => {
		await bootstrap()
		await edit(dataPath('source'), (text) =>
			text
				.replace(
					"anchors: { about: 'wp:page:1003' }",
					"anchors: { watermark: 'wp:attachment:1105' }",
				)
				.replace('[ничего не придумано]', '[ничего не придумано, lorem ipsum]')
				.concat('postFormats: { video: skip }\n'),
		)
		const changed = parse(await readFile(dataPath('source'), 'utf8')) as object
		expect(changed).toMatchObject({
			anchors: { watermark: 'wp:attachment:1105' },
			placeholderMarkers: ['ничего не придумано', 'lorem ipsum'],
			postFormats: { video: 'skip' },
		})
		for (const args of [['import', '--check'], ['decisions:review'], ['decisions:check']]) {
			const result = await run(...args)
			expect(result.err).toBe('')
			expect(result.code).toBe(0)
		}
	})

	it('fails on a corpus manifest without a digest of the source config', async () => {
		await bootstrap()
		const manifest = JSON.parse(await readFile(manifestPath(), 'utf8')) as Record<
			string,
			unknown
		>
		delete manifest.sourceConfig
		await writeFile(manifestPath(), JSON.stringify(manifest))
		const result = await run('import', '--check')
		expect(result.code).toBe(1)
		expect(result.err).toContain(`records no digest of ${DATA_FILE.source}`)
		expect(result.err).toContain('normalize')
	})

	it('lists the same errors as decisions:check before the first import', async () => {
		await writeMigrationSite(workspace, root)
		await edit(dataPath('decisions'), (text) =>
			text
				.replace('wp:attachment:1105', 'wp:attachment:1199')
				.replace(
					'canonical: { collection: photos, id: harbor-pier }',
					'canonical: { collection: photos, id: harbor-pier }\n      publicationIntent: published\n      provenance: { source: owner-review }',
				),
		)
		const imported = await run('import')
		const checked = await run('decisions:check')
		expect(imported.code).toBe(1)
		expect(checked.code).toBe(1)
		expect(reason(imported.err)).toBe(reason(checked.err))
		expect(reason(checked.err).split('\n')).toEqual([
			'reconciliation errors:',
			'  - attachments: unknown legacy ID "wp:attachment:1199" (not in the legacy corpus)',
			'  - attachments: missing disposition for legacy ID "wp:attachment:1105"',
			'  - published "wp:attachment:1101" → harbor-pier is not present in the active image descriptor',
		])
	})

	it('names a missing role of a published photo as decisions:check does', async () => {
		await writeMigrationSite(workspace, root)
		await edit(dataPath('decisions'), (text) =>
			text.replace(
				'canonical: { collection: photos, id: harbor-pier }',
				'canonical: { collection: photos, id: harbor-pier }\n      publicationIntent: published\n      provenance: { source: owner-review }',
			),
		)
		type Release = {
			manifest: {
				photos: Record<string, { derivatives: { objectKey: string; width: number }[] }>
			}
		}
		await edit(sitePath('src/generated/images-release.json'), (text) => {
			const release = JSON.parse(text) as Release
			const { photos } = release.manifest
			const active = photos['salt-dawn']!
			// the thumbnail takes widths up to 400
			photos['harbor-pier'] = {
				...active,
				derivatives: active.derivatives
					.filter(({ width }) => width > 400)
					.map((item) => ({
						...item,
						objectKey: item.objectKey.replace('salt-dawn/', 'harbor-pier/'),
					})),
			}
			return JSON.stringify(release)
		})
		const imported = await run('import')
		const checked = await run('decisions:check')
		expect(imported.code).toBe(1)
		expect(checked.code).toBe(1)
		expect(reason(checked.err)).toBe(
			'reconciliation errors:\n  - published "wp:attachment:1101" → harbor-pier is missing required surface roles: thumbnail',
		)
		expect(reason(imported.err)).toBe(reason(checked.err))
	})

	it('stops on an open blocking item with the text of decisions:check', async () => {
		await bootstrap()
		await edit(dataPath('decisions'), (text) =>
			text.replace(
				'reason: a folder-only photo',
				'reason: a folder-only photo\n      reviewItems: [is the folder photo a duplicate?]',
			),
		)
		const imported = await run('import', '--bootstrap')
		expect(imported.code).toBe(1)
		expect(imported.err).toContain('1 unresolved blocking review item(s)')
		expect(reason(imported.err)).toBe(reason((await run('decisions:check')).err))
	})

	it('stops on a published decision whose source is not the owner', async () => {
		await writeMigrationSite(workspace, root)
		await edit(dataPath('decisions'), (text) =>
			text.replace(
				'reason: the About page\n      publicationIntent: published\n      provenance: { source: import-confirmation }',
				'reason: the About page\n      publicationIntent: published\n      provenance: { source: legacy-status }',
			),
		)
		const imported = await run('import')
		expect(imported.code).toBe(1)
		expect(imported.err).toContain('published "wp:page:1003" requires owner provenance')
		expect(existsSync(dataPath('ownership'))).toBe(false)
	})
})

describe('a closed migration phase', () => {
	// the lock of the site with `migration.closed` set, as config resolve writes it from site.yaml
	async function closeMigration(closed: boolean) {
		const file = sitePath(SITE_LOCK)
		const lock = parse(await readFile(file, 'utf8')) as { site: { migration: object } }
		lock.site.migration = { ...lock.site.migration, closed }
		await writeFile(file, stringify(lock), 'utf8')
	}

	it('fails import before writing any file, and imports once the phase is open again', async () => {
		await writeMigrationSite(workspace, root)
		await closeMigration(true)
		const before = await snapshotTree()
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toBe(`import FAIL: ${CLOSED_PHASE}`)
		expect(await snapshotTree()).toEqual(before)
		expect(existsSync(sitePath('src/content/albums'))).toBe(false)

		await closeMigration(false)
		const open = await run('import')
		expect(open.err).toBe('')
		expect(open.code).toBe(0)
		expect(existsSync(sitePath('src/content/albums'))).toBe(true)
	})

	it('fails every command but --help', async () => {
		await writeMigrationSite(workspace, root)
		await closeMigration(true)
		for (const { name } of COMMANDS) {
			const result = await run(name, ...requiredOptions(name))
			expect(result.code, name).toBe(1)
			expect(result.err, name).toBe(`${name} FAIL: ${CLOSED_PHASE}`)
		}
		expect((await run('import', '--help')).code).toBe(0)
	})

	// an import of a changed publication input interrupted after one published file, its lock
	// expired and its process gone, as a crash leaves it; returns the tree from before the run
	async function interruptImport(): Promise<Map<string, string>> {
		await bootstrap()
		const input = sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.publicationInput)
		const changed = (await readFile(input, 'utf8')).replace('Salt Flats', 'Salt Plains')
		await writeFile(input, changed)
		const before = await snapshotTree('.')
		const inspectProcess = async (pid: number) =>
			pid === process.pid
				? { state: 'running' as const, start: 'now' }
				: { state: 'absent' as const }
		const context = {
			cwd: workspace,
			env: {},
			options: { '--root': root, '--bootstrap': true } as Record<string, string | true>,
			root,
			out: () => {},
			err: () => {},
		}
		await expect(
			runImport(context, { interruptAfter: 1, inspectProcess, leaseMs: 30_000 }),
		).rejects.toThrow('Interrupted after 1 files')
		expire(JSON.parse(await read(IMPORT_CACHE_DIR, 'lock')) as Record<string, unknown>)
		return before
	}

	const expire = (lock: Record<string, unknown>) =>
		writeFile(
			sitePath(IMPORT_CACHE_DIR, 'lock'),
			JSON.stringify({ ...lock, pid: 999_999, heartbeatAt: '2000-01-01T00:00:00.000Z' }),
		)

	it('lets import only roll back an interrupted transaction, refusing the rest by naming it', async () => {
		const before = await interruptImport()
		await closeMigration(true)
		before.set(SITE_LOCK, await read(SITE_LOCK))
		expect(existsSync(sitePath(IMPORT_CACHE_DIR, 'journal.json'))).toBe(true)

		for (const { name } of COMMANDS.filter(({ name }) => name !== 'import')) {
			const result = await run(name, ...requiredOptions(name))
			expect(result.code, name).toBe(1)
			expect(result.err, name).toBe(`${name} FAIL: ${CLOSED_PHASE}; ${PENDING_TRANSACTION}`)
		}
		const check = await run('import', '--check')
		expect(check.err).toBe(`import FAIL: ${CLOSED_PHASE}; ${PENDING_TRANSACTION}`)

		const result = await run('import', '--bootstrap')
		expect(result.code).toBe(1)
		expect(result.out).toContain('import: recovered an interrupted transaction')
		expect(result.err).toBe(`import FAIL: ${ROLLED_BACK}; ${CLOSED_PHASE}`)
		expect(await snapshotTree('.')).toEqual(before)

		const again = await run('import')
		expect(again.code).toBe(1)
		expect(again.err).toBe(`import FAIL: ${CLOSED_PHASE}`)
	})

	it('names an interrupted transaction in --check of the open phase before a broken input', async () => {
		await interruptImport()
		await writeFile(sitePath(DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions), '{ broken\n')
		const result = await run('import', '--check')
		expect(result.code).toBe(1)
		expect(result.err).toContain('The import lock or journal exists before --check')
	})

	it('lets import remove an expired lock left without a journal, writing nothing else', async () => {
		await writeMigrationSite(workspace, root)
		await closeMigration(true)
		const before = await snapshotTree('.')
		await mkdir(sitePath(IMPORT_CACHE_DIR), { recursive: true })
		await expire({ token: 'gone', processStart: 'then', startedAt: '2000-01-01T00:00:00.000Z' })
		const result = await run('import')
		expect(result.code).toBe(1)
		expect(result.err).toBe(`import FAIL: ${LOCK_REMOVED}; ${CLOSED_PHASE}`)
		expect(await snapshotTree('.')).toEqual(before)
	})
})
