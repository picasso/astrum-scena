import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { MIGRATION_FIXTURES, writeMigrationSite } from './__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	type SiteLanguagesVariant,
} from './__fixtures__/wordpress/dump.ts'
import { runCli } from './cli/run.ts'
import { CORPUS_FILE } from './legacy-corpus.ts'
import { dataFile, migrationPaths, REPORT_FILE } from './paths.ts'

// the decisions and the corpus of the fixtures, valid for 0.14.2, keep the import and the review
// packet that release wrote. The digests were recorded by 0.14.2 itself: a mismatch is a change for a
// site already migrated, never a reason to record them again

const RECORDED = path.join(MIGRATION_FIXTURES, 'import-0.14.2.json')

type Digests = Record<string, string>

// a path of the record names the two directories the site config sets, not their values
const recordedPath = (file: string): string =>
	file
		.replace(`${DEFAULT_MIGRATION.dataDir}/`, '<dataDir>/')
		.replace(`${DEFAULT_MIGRATION.reportsDir}/`, '<reportsDir>/')

let workspace: string
let root: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
})

afterEach(() => removeDir(workspace))

async function run(command: string): Promise<void> {
	const err: string[] = []
	const code = await runCli([command, '--root', root], {
		cwd: workspace,
		env: {},
		out: () => {},
		err: (line) => err.push(line),
	})
	expect(err.join('\n')).toBe('')
	expect(code).toBe(0)
}

async function edit(file: string, change: (text: string) => string): Promise<void> {
	const before = await readFile(file, 'utf8')
	const after = change(before)
	expect(after).not.toBe(before)
	await writeFile(file, after)
}

// the files the import owns, its report among them, and the review packet
async function importedDigests(): Promise<Digests> {
	for (const command of ['decisions:review', 'decisions:check', 'import']) await run(command)
	const ownership = JSON.parse(
		await readFile(dataFile(migrationPaths(root), 'ownership'), 'utf8'),
	) as { files: { path: string; sha256: string }[] }
	const review = path.posix.join(DEFAULT_MIGRATION.reportsDir, REPORT_FILE.contentReview)
	return {
		...Object.fromEntries(
			ownership.files.map((file) => [recordedPath(file.path), file.sha256]),
		),
		[recordedPath(review)]: createHash('sha256')
			.update(await readFile(path.join(root, review)))
			.digest('hex'),
	}
}

// an About page with an inline photo restored and one left out, and an article whose photo is deferred
async function addInlinePhotos(): Promise<void> {
	const paths = migrationPaths(root)
	await edit(path.join(paths.normalized, CORPUS_FILE.pages), (text) =>
		text.replace(
			'Синтетическая страница.',
			'<img class=\\"wp-image-1106\\" /><img class=\\"wp-image-1107\\" />\\n\\nСинтетическая страница.',
		),
	)
	await edit(path.join(paths.normalized, CORPUS_FILE.articles), (text) =>
		text.replace('Запись блога.', 'Запись блога. <img class=\\"wp-image-1101\\" />'),
	)
	await edit(dataFile(paths, 'decisions'), (text) =>
		text
			.replace(
				'    inProse: []\n',
				`    inProse:
        - ref: the portrait of the author
          legacyAttachmentId: 1106
          disposition: restore
          canonicalPhotoId: salt-dawn
          placement: { ru: Синтетическая }
          reason: the portrait returns to the page
          provenance: { source: owner-review }
        - ref: the crust
          legacyAttachmentId: 1107
          disposition: exclude
          reason: the page no longer needs it
`,
			)
			.replace(
				'documentMedia: []',
				'documentMedia:\n    - legacyId: wp:article:1030\n      inProseAttachmentIds: [1101]\n      disposition: defer\n      reason: later',
			),
	)
}

describe('a migration of 0.14.2', () => {
	it.each<[string, SiteLanguagesVariant, boolean]>([
		['bilingual', 'bilingual', false],
		['with inline photos', 'bilingual', true],
		['of one locale', 'ru', false],
	])('imports the same bytes: %s', async (name, languages, inline) => {
		await writeMigrationSite(workspace, root, DEFAULT_MIGRATION, languages)
		if (inline) await addInlinePhotos()
		const recorded = JSON.parse(await readFile(RECORDED, 'utf8')) as Record<string, Digests>
		expect(await importedDigests()).toEqual(recorded[name])
	})
})
