import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { writeMigrationSite } from './__fixtures__/migration/site.ts'
import { makeTempDir, removeDir } from './__fixtures__/wordpress/dump.ts'
import { loadContentInventory } from './content-inventory.ts'
import { CORPUS_FILE } from './legacy-corpus.ts'
import { migrationPaths } from './paths.ts'
import type { GalleryRef } from './wordpress/normalize.ts'

let workspace: string
let root: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
})

afterEach(() => removeDir(workspace))

// gives one document of the corpus these galleries, as normalize would write them
async function setGalleries(kind: 'articles' | 'pages', legacyId: string, galleries: GalleryRef[]) {
	const file = path.join(migrationPaths(root).normalized, CORPUS_FILE[kind])
	const rows = (await readFile(file, 'utf8'))
		.trimEnd()
		.split('\n')
		.map((line) => JSON.parse(line) as { legacyId: string })
	expect(rows.map((row) => row.legacyId)).toContain(legacyId)
	const changed = rows.map((row) => (row.legacyId === legacyId ? { ...row, galleries } : row))
	await writeFile(file, `${changed.map((row) => JSON.stringify(row)).join('\n')}\n`)
}

const gallery = (photos: Partial<GalleryRef>): GalleryRef => ({
	attachmentIds: [],
	folderIds: [],
	tag: null,
	...photos,
})

describe('loadContentInventory', () => {
	it('loads the corpus, the registry and the release from the paths of `migration`', async () => {
		await writeMigrationSite(workspace, root, { dataDir: 'data/wp', reportsDir: 'reports/wp' })
		const inventory = await loadContentInventory(root, migrationPaths(root))
		expect(inventory.albums).toEqual(['wp:album:1010', 'wp:album:1011', 'wp:album:1012'])
		expect(inventory.attachments).toHaveLength(7)
		expect([...inventory.masterMatched].sort()).toEqual([
			'wp:attachment:1101',
			'wp:attachment:1102',
			'wp:attachment:1106',
			'wp:attachment:1107',
		])
		expect([...inventory.activePhotoRoles.keys()].sort()).toEqual(['salt-crust', 'salt-dawn'])
	})

	it('takes the rule of a row with a master from the core', async () => {
		await writeMigrationSite(workspace, root)
		const sha = '1'.repeat(64)
		const row = (
			status: string,
			masterFilename: string | null,
			masterSha256: string | null,
			fallback?: string,
		) =>
			JSON.stringify({
				legacyId: 'wp:attachment:1101',
				masterFilename,
				masterSha256,
				status,
				...(fallback ? { fallback } : {}),
			})
		const registry = path.join(root, 'data/images/masters.jsonl')
		const load = async (...rows: string[]) => {
			await writeFile(registry, `${['{"schemaVersion":1}', ...rows].join('\n')}\n`)
			return (await loadContentInventory(root, migrationPaths(root))).masterMatched.size
		}
		expect(await load(row('matched', 'pier.jpg', sha))).toBe(1)
		expect(await load(row('later', null, sha, '2020/05/harbor-01.jpg'))).toBe(1)
		expect(await load(row('open', 'pier.jpg', sha))).toBe(0)
		expect(await load(row('open', null, null))).toBe(0)
	})

	it('goes without a registry only when there is none, not when it cannot be read', async () => {
		await writeMigrationSite(workspace, root)
		const registry = path.join(root, 'data/images/masters.jsonl')
		await rm(registry)
		expect((await loadContentInventory(root, migrationPaths(root))).masterMatched.size).toBe(0)
		await mkdir(registry)
		await expect(loadContentInventory(root, migrationPaths(root))).rejects.toThrow('EISDIR')
	})

	it('takes the About page as an option', async () => {
		await writeMigrationSite(workspace, root)
		const paths = migrationPaths(root)
		const corpus = path.join(paths.normalized, 'pages.jsonl')
		// an in-prose image on the synthetic About page
		await writeFile(
			corpus,
			(await readFile(corpus, 'utf8')).replace(
				'Синтетическая страница.',
				'Синтетическая страница. <img class=\\"wp-image-1106\\" src=\\"salt-01.jpg\\" />',
			),
		)
		const about = await loadContentInventory(root, paths, { aboutLegacyId: 'wp:page:1003' })
		expect(about.aboutInProseIds).toEqual([1106])
		// with the default anchor the page is an ordinary document
		expect((await loadContentInventory(root, paths)).aboutInProseIds).toEqual([])
	})

	it('lists the inline images of every other document', async () => {
		await writeMigrationSite(workspace, root)
		const paths = migrationPaths(root)
		const corpus = path.join(paths.normalized, 'articles.jsonl')
		await writeFile(
			corpus,
			(await readFile(corpus, 'utf8')).replace(
				'A blog post.',
				'A blog post. <img class=\\"wp-image-1107\\" /> <img class=\\"wp-image-1101\\" />',
			),
		)
		const inventory = await loadContentInventory(root, paths, { aboutLegacyId: 'wp:page:1003' })
		expect(inventory.documentsWithMedia).toEqual(['wp:article:1030'])
		expect(inventory.documentInProseIds).toEqual(new Map([['wp:article:1030', [1101, 1107]]]))
		expect(inventory.documentGalleryIds.size).toBe(0)
		expect(inventory.aboutInProseIds).toEqual([])
	})

	it('lists the photos a document shows from its folders or by its tag', async () => {
		await writeMigrationSite(workspace, root)
		await setGalleries('articles', 'wp:article:1020', [
			gallery({ folderIds: [301], folderAttachmentIds: [1103, 1101] }),
			gallery({ tag: 'recent', tagAttachmentIds: [1107] }),
		])
		// a gallery with attachments shows them alone, whatever its folders hold
		await setGalleries('articles', 'wp:article:1030', [
			gallery({ attachmentIds: [1106], folderIds: [301], folderAttachmentIds: [1101] }),
		])
		const inventory = await loadContentInventory(root, migrationPaths(root))
		expect(inventory.documentsWithMedia).toEqual(['wp:article:1020', 'wp:article:1030'])
		expect(inventory.documentGalleryIds).toEqual(
			new Map([
				['wp:article:1020', [1101, 1103, 1107]],
				['wp:article:1030', [1106]],
			]),
		)
	})

	it('keeps the position of an About gallery behind one that shows no photo', async () => {
		await writeMigrationSite(workspace, root)
		await setGalleries('pages', 'wp:page:1003', [
			gallery({ folderIds: [399] }),
			gallery({ folderIds: [301], folderAttachmentIds: [1103, 1101] }),
			gallery({ tag: 'recent', tagAttachmentIds: [1107] }),
		])
		const inventory = await loadContentInventory(root, migrationPaths(root), {
			aboutLegacyId: 'wp:page:1003',
		})
		expect(inventory.aboutGalleries).toEqual([
			{ position: 1, photoIds: [1101, 1103] },
			{ position: 2, photoIds: [1107] },
		])
	})
})
