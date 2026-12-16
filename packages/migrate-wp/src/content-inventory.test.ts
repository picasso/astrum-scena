import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { writeMigrationSite } from './__fixtures__/migration/site.ts'
import { makeTempDir, removeDir } from './__fixtures__/wordpress/dump.ts'
import { runCli } from './cli/run.ts'
import { EXTRA_MASTERS_COUNT, loadContentInventory } from './content-inventory.ts'
import { migrationPaths } from './paths.ts'

let workspace: string
let root: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
})

afterEach(() => removeDir(workspace))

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
		expect(inventory.extraMastersCount).toBe(EXTRA_MASTERS_COUNT)
		expect([...inventory.activePhotoRoles.keys()].sort()).toEqual(['salt-crust', 'salt-dawn'])
		// before the first import nothing is owned
		expect(inventory.importedCanonical.size).toBe(0)
	})

	it('reads the imported entities from the ownership sidecar', async () => {
		await writeMigrationSite(workspace, root)
		const env = { cwd: workspace, out: () => {}, err: () => {} }
		expect(await runCli(['import', '--root', root], env)).toBe(0)
		const inventory = await loadContentInventory(root, migrationPaths(root))
		expect([...inventory.importedCanonical].sort()).toEqual([
			'albums/salt-flats',
			'articles/field-notes',
			'courses/first-snow',
			'pages/about',
			'photos/harbor-lighthouse',
			'photos/harbor-pier',
			'photos/salt-crust',
			'photos/salt-dawn',
		])
	})

	it('takes the About page and the extra master count as options', async () => {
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
		const about = await loadContentInventory(root, paths, {
			aboutLegacyId: 'wp:page:1003',
			extraMastersCount: 2,
		})
		expect(about.extraMastersCount).toBe(2)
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
})
