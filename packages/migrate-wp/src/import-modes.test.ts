import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { loadSyntheticInputs, type SyntheticInputs } from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import { buildFullDraftCandidate } from './full-mapping.ts'
import { applyPublicationIntent, checkFullCandidate } from './import-modes.ts'
import { dataFile } from './paths.ts'

let synthetic: SyntheticInputs

beforeEach(async () => {
	synthetic = await loadSyntheticInputs()
})

afterEach(() => removeDir(synthetic.workspace))

describe('applyPublicationIntent', () => {
	it('publishes by intent and dates a photo without one by the activation date', () => {
		const draft = buildFullDraftCandidate(
			synthetic.inputs,
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		// one photo arrives dated, the other without a date
		const dated = draft.snapshot.photos.map((photo) => {
			if (photo.id === 'salt-dawn')
				return { ...photo, data: { ...photo.data, publishedAt: '2025-03-04' } }
			if (photo.id === 'salt-crust')
				return { ...photo, data: { ...photo.data, publishedAt: undefined } }
			return photo
		})
		const snapshot = applyPublicationIntent(
			{ ...draft.snapshot, photos: dated },
			synthetic.decisions,
			'2026-02-01',
			synthetic.site,
		)
		const status = (id: string) => snapshot.photos.find((photo) => photo.id === id)?.data.status
		expect(status('salt-dawn')).toBe('published')
		expect(status('harbor-pier')).toBe('draft')
		expect(snapshot.albums.find((album) => album.id === 'salt-flats')?.data.status).toBe(
			'published',
		)
		const publishedAt = (id: string) =>
			snapshot.photos.find((photo) => photo.id === id)?.data.publishedAt
		expect(publishedAt('salt-crust')).toBe('2026-02-01')
		expect(publishedAt('salt-dawn')).toBe('2025-03-04')
	})
})

describe('applyPublicationIntent without an activation date', () => {
	// publishes the corpus with the dates given by photo id, the other photos undated
	const applyWith = (dates: Record<string, string>, activationDate?: string) => {
		const draft = buildFullDraftCandidate(
			synthetic.inputs,
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		const photos = draft.snapshot.photos.map((photo) => ({
			...photo,
			data: { ...photo.data, publishedAt: dates[photo.id] },
		}))
		return applyPublicationIntent(
			{ ...draft.snapshot, photos },
			synthetic.decisions,
			activationDate,
			synthetic.site,
		)
	}
	const publishedIds = () => {
		const ids = applyWith({}, '2026-02-01')
			.photos.filter((photo) => photo.data.status === 'published')
			.map((photo) => photo.id)
		expect(ids.length).toBeGreaterThan(1)
		return ids
	}
	const undatedError = (ids: string[]) =>
		new Error(
			[
				'Published photos without a date; set activationDate (YYYY-MM-DD) in publication-input.yaml:',
				...ids.map((id) => `  - ${id} (src/content/photos/${id}.yaml)`),
			].join('\n'),
		)

	it('names every undated photo with its file and the field to fill', () => {
		expect(() => applyWith({})).toThrow(undatedError(publishedIds()))
	})

	it('names only the undated photos and passes when every one has a date', () => {
		const [dated, ...undated] = publishedIds()
		expect(() => applyWith({ [dated!]: '2025-03-04' })).toThrow(undatedError(undated))
		const dates = Object.fromEntries([dated!, ...undated].map((id) => [id, '2025-03-04']))
		expect(() => applyWith(dates)).not.toThrow()
	})
})

describe('checkFullCandidate', () => {
	it('builds and reconciles the whole candidate without writing', async () => {
		const check = await checkFullCandidate(synthetic.root, synthetic.paths)
		expect(Object.keys(check).sort()).toEqual([
			'candidate',
			'decisions',
			'notices',
			'reconciliation',
			'referenceLocale',
			'translationCounts',
		])
		expect(check.referenceLocale).toBe('ru')
		expect(check.translationCounts.approved).toBe(1)
	})

	it('fails closed on a published photo without active images, as decisions:check does', async () => {
		const release = path.join(synthetic.root, 'src/generated/images-release.json')
		const descriptor = JSON.parse(await readFile(release, 'utf8')) as {
			manifest: { photos: Record<string, unknown> }
		}
		delete descriptor.manifest.photos['salt-crust']
		await writeFile(release, JSON.stringify(descriptor))
		await expect(checkFullCandidate(synthetic.root, synthetic.paths)).rejects.toThrow(
			'current-active "wp:attachment:1107" → salt-crust is not present in the active image descriptor',
		)
	})

	// harbor-pier is in no published album, so only the gate over standalone photos sees its text
	async function publishStandalonePier(englishTitle: string): Promise<void> {
		const decisionsFile = dataFile(synthetic.paths, 'decisions')
		await writeFile(
			decisionsFile,
			(await readFile(decisionsFile, 'utf8')).replace(
				'reason: a photo of the excluded album, kept as a draft',
				'reason: a standalone photo\n      publicationIntent: published\n      publicationStage: current-active\n      provenance: { source: image-activation }',
			),
		)
		const release = path.join(synthetic.root, 'src/generated/images-release.json')
		const descriptor = JSON.parse(await readFile(release, 'utf8')) as {
			manifest: { photos: Record<string, { derivatives: { objectKey: string }[] }> }
		}
		const template = descriptor.manifest.photos['salt-dawn']!
		descriptor.manifest.photos['harbor-pier'] = {
			...template,
			derivatives: template.derivatives.map((derivative) => ({
				...derivative,
				objectKey: derivative.objectKey.replace('salt-dawn/', 'harbor-pier/'),
			})),
		}
		await writeFile(release, JSON.stringify(descriptor))
		const photos = path.join(synthetic.paths.normalized, 'photos.jsonl')
		await writeFile(
			photos,
			(await readFile(photos, 'utf8')).replace('"en":"Pier"', `"en":"${englishTitle}"`),
		)
	}

	it('publishes a standalone photo with clean English text', async () => {
		await publishStandalonePier('Pier')
		const check = await checkFullCandidate(synthetic.root, synthetic.paths)
		const pier = check.candidate.snapshot.photos.find((photo) => photo.id === 'harbor-pier')
		expect(pier?.data.status).toBe('published')
	})

	it('gates a published standalone photo whose English text has Cyrillic', async () => {
		await publishStandalonePier('Причал')
		await expect(checkFullCandidate(synthetic.root, synthetic.paths)).rejects.toThrow(
			/harbor-pier.*title\.en still holds ru text/,
		)
	})

	it('fails closed on an approved translation the decisions do not expect', async () => {
		const file = dataFile(synthetic.paths, 'translations')
		await writeFile(
			file,
			(await readFile(file, 'utf8')).replace('key: field-notes', 'key: field-notes-old'),
		)
		await expect(checkFullCandidate(synthetic.root, synthetic.paths)).rejects.toThrow(
			'translations: key "field-notes-old" is not in the decision translate-set',
		)
	})
})

describe.each(['ru', 'en'] as const)('checkFullCandidate on a monolingual %s site', (locale) => {
	let monolingual: SyntheticInputs

	beforeEach(async () => {
		monolingual = await loadSyntheticInputs(locale)
	})

	afterEach(() => removeDir(monolingual.workspace))

	it('builds the candidate of the one locale with albums, photos and articles', async () => {
		const check = await checkFullCandidate(monolingual.root, monolingual.paths)
		const { snapshot, documents } = check.candidate
		expect(check.referenceLocale).toBe(locale)
		expect(snapshot.albums.length).toBeGreaterThan(0)
		expect(snapshot.photos.length).toBeGreaterThan(0)
		expect(snapshot.articles.length).toBeGreaterThan(0)
		expect(Object.keys(snapshot.albums[0]!.data.title)).toEqual([locale])
		expect(new Set(documents.map((document) => document.entry.data.locale))).toEqual(
			new Set([locale]),
		)
		expect(check.translationCounts).toMatchObject({ translated: 0, notNeeded: 2 })
	})
})
