import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadSyntheticInputs, type SyntheticInputs } from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import type { AboutMediaRef } from './decisions.ts'
import { buildFullDraftCandidate, buildFullMapping } from './full-mapping.ts'
import {
	buildImportCandidate,
	parseDocumentData,
	serializeLegacyMarkdown,
	serializeLegacyPlainText,
} from './importer.ts'

let synthetic: SyntheticInputs

beforeAll(async () => {
	synthetic = await loadSyntheticInputs()
})

afterAll(() => removeDir(synthetic.workspace))

const mapping = () => buildFullMapping(synthetic.inputs, synthetic.site, synthetic.source)

const build = (value = mapping()) =>
	buildImportCandidate(
		synthetic.corpus,
		value,
		synthetic.siteTaxonomy,
		synthetic.site,
		synthetic.source,
	)

describe('legacy text', () => {
	it('decodes `&amp;` last, so an escaped entity stays text', () => {
		expect(serializeLegacyPlainText('Fish &amp;lt;b&amp;gt; chips &amp; peas <i>x</i>')).toBe(
			'Fish &lt;b&gt; chips & peas x',
		)
		expect(serializeLegacyMarkdown('Fish &amp;lt;b&amp;gt; chips', { title: 'Fish' })).toBe(
			'Fish &lt;b&gt; chips',
		)
	})

	it('escapes Markdown metacharacters of legacy text', () => {
		expect(serializeLegacyMarkdown('Первый абзац[,]Второй абзац', { title: 'x' })).toBe(
			'Первый абзац\\[,\\]Второй абзац',
		)
	})
})

describe('parseDocumentData', () => {
	it('validates a course as a page with its course status', () => {
		const course = parseDocumentData('courses', {
			translationKey: 'first-snow',
			locale: 'en',
			slug: 'first-snow',
			title: 'First Snow',
			status: 'draft',
			courseStatus: 'archive',
		})
		expect(course).toMatchObject({ courseStatus: 'archive' })
		expect(() =>
			parseDocumentData('courses', {
				translationKey: 'first-snow',
				locale: 'en',
				slug: 'first-snow',
				title: 'First Snow',
				status: 'draft',
				courseStatus: 'someday',
			}),
		).toThrow()
	})
})

describe('buildImportCandidate', () => {
	it('builds draft albums and photos with their legacy ids and mapped places', () => {
		const candidate = build()
		const album = candidate.snapshot.albums.find((entry) => entry.id === 'salt-flats')
		expect(album?.data).toMatchObject({
			status: 'draft',
			category: 'journeys',
			coverId: 'salt-dawn',
			photoIds: ['salt-dawn', 'salt-crust'],
			legacyId: 'wp:album:1012',
		})
		const pier = candidate.snapshot.photos.find((entry) => entry.id === 'harbor-pier')
		expect(pier?.data).toMatchObject({ status: 'draft', placeId: 'amber-bay' })
		expect(candidate.report).toContainEqual(
			expect.objectContaining({
				entity: 'wp:attachment:1101',
				field: 'albumIds',
				action: 'drop',
				detail: 'legacy album 1010 is not imported',
			}),
		)
	})

	it('writes the course status on the reference locale only', () => {
		const course = build().documents.filter((document) => document.collection === 'courses')
		const byLocale = new Map(course.map((document) => [document.entry.data.locale, document]))
		expect(byLocale.get('ru')?.entry.data).toMatchObject({ courseStatus: 'archive' })
		expect(byLocale.get('en')?.entry.data).not.toHaveProperty('courseStatus')
	})

	it('fails on a mapping that names a legacy record the corpus lacks', () => {
		const value = mapping()
		const [album] = value.albums
		expect(() =>
			build({ ...value, albums: [{ ...album!, legacyId: 'wp:album:1099' }] }),
		).toThrow('matched 0 corpus records')
	})

	it('fails on a legacy tag without an alias or a drop', () => {
		expect(() => build({ ...mapping(), tagAliases: {} })).toThrow('Unmapped post_tag "dusk"')
	})

	it('maps the terms of a dimension taxonomy to the values of the site dimension by slug', () => {
		const term = { id: 77, name: 'Worlds 2018', slug: 'worlds-2018', taxonomy: 'competition' }
		const corpus = {
			...synthetic.corpus,
			photos: synthetic.corpus.photos.map((photo) =>
				photo.wordpressId === 1101 ? { ...photo, terms: [...photo.terms, term] } : photo,
			),
		}
		const rules = {
			...synthetic.source,
			taxonomies: { ...synthetic.source.taxonomies, dimensions: { events: 'competition' } },
		}
		const events = synthetic.siteTaxonomy.dimensions.events!
		const taxonomy = {
			...synthetic.siteTaxonomy,
			dimensions: {
				...synthetic.siteTaxonomy.dimensions,
				events: [...events, { ...events[0]!, id: 'worlds-2018' }],
			},
		}
		const pier = (candidate: ReturnType<typeof build>) =>
			candidate.snapshot.photos.find((entry) => entry.id === 'harbor-pier')?.data
		const value = mapping()
		const candidate = buildImportCandidate(corpus, value, taxonomy, synthetic.site, rules)
		expect(pier(candidate)?.dimensions).toEqual({ events: ['worlds-2018'] })
		// without the taxonomy in the source config the term is not read
		expect(
			pier(buildImportCandidate(corpus, value, taxonomy, synthetic.site, synthetic.source))
				?.dimensions,
		).toBeUndefined()
		expect(() =>
			buildImportCandidate(corpus, value, synthetic.siteTaxonomy, synthetic.site, rules),
		).toThrow('Unmapped competition "worlds-2018" on wp:attachment:1101')
	})
})

describe('legacy embeds', () => {
	const body = 'Snow.\n[video mp4="https://video.example/3.mp4"][/video]\nhttps://video.example/4'
	const withFirstSnow = (format: string, text: string) => ({
		...synthetic.corpus,
		articles: synthetic.corpus.articles.map((article) =>
			article.legacyId === 'wp:article:1030'
				? {
						...article,
						format,
						content: {
							...article.content,
							value: Object.fromEntries(
								Object.keys(article.content.value).map((locale) => [locale, text]),
							),
						},
					}
				: article,
		),
	})
	const candidateOf = (format: string, text = body) =>
		buildImportCandidate(
			withFirstSnow(format, text),
			mapping(),
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
	const embedRows = (format: string, text = body) =>
		candidateOf(format, text)
			.report.filter(
				(item) => item.entity === 'wp:article:1030' && item.field === 'content.en.embed',
			)
			.map((item) => `${item.action} ${item.detail}`)

	it('keeps the video shortcode and a bare URL line of a video post as links', () => {
		const english = candidateOf('video').documents.find(
			(document) =>
				document.entry.data.translationKey === 'first-snow' &&
				document.entry.data.locale === 'en',
		)
		expect(english?.body).toContain('(<https://video.example/3.mp4>)')
		expect(english?.body).toContain('(<https://video.example/4>)')
		expect(embedRows('video')).toEqual([
			'review video embed kept as a link: https://video.example/3.mp4',
			'review video embed kept as a link: https://video.example/4',
		])
	})

	it('lists the video shortcode of another post as dropped, the bare URL staying text', () => {
		expect(embedRows('standard')).toEqual(['drop embed removed: https://video.example/3.mp4'])
	})

	const englishBody = (format: string, text: string) =>
		candidateOf(format, text).documents.find(
			(document) =>
				document.entry.data.translationKey === 'first-snow' &&
				document.entry.data.locale === 'en',
		)?.body

	it('keeps an iframe of a video post as a link, listed for review', () => {
		const iframe = 'Snow.\n<iframe src="https://video.example/5"></iframe>'
		expect(englishBody('video', iframe)).toContain('(<https://video.example/5>)')
		expect(embedRows('video', iframe)).toEqual([
			'review video embed kept as a link: https://video.example/5',
		])
	})

	it('takes the URL of a video shortcode from its body', () => {
		const paired = 'Snow.\n[video]https://video.example/a.mp4[/video]'
		expect(englishBody('video', paired)).toContain('(<https://video.example/a.mp4>)')
		expect(embedRows('standard', paired)).toEqual([
			'drop embed removed: https://video.example/a.mp4',
		])
	})

	it('reads an unquoted iframe source', () => {
		expect(
			embedRows('standard', 'Snow.\n<iframe src=https://video.example/6></iframe>'),
		).toEqual(['drop embed removed: https://video.example/6'])
	})
})

describe('gallery report', () => {
	it('lists the folder photos a gallery of attachments leaves out of the album', () => {
		const corpus = {
			...synthetic.corpus,
			albums: synthetic.corpus.albums.map((album) =>
				album.legacyId === 'wp:album:1010'
					? {
							...album,
							galleries: album.galleries.map((gallery, index) =>
								index === 0
									? { ...gallery, folderIds: [301], folderAttachmentIds: [1103] }
									: gallery,
							),
						}
					: album,
			),
		}
		const candidate = buildImportCandidate(
			corpus,
			mapping(),
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		expect(candidate.report).toContainEqual({
			entity: 'wp:album:1010',
			field: 'galleries[0]',
			action: 'review',
			detail: 'photos 1103 of media folders 301 not added: the gallery names attachments',
		})
	})
	const withSaltGallery = (
		gallery: SyntheticInputs['corpus']['albums'][number]['galleries'][number],
	) => {
		const corpus = {
			...synthetic.corpus,
			albums: synthetic.corpus.albums.map((album) =>
				album.legacyId === 'wp:album:1012' ? { ...album, galleries: [gallery] } : album,
			),
		}
		const value = buildFullMapping(
			{ ...synthetic.inputs, corpus },
			synthetic.site,
			synthetic.source,
		)
		return {
			albumMap: value.albums.find((album) => album.legacyId === 'wp:album:1012'),
			candidate: buildImportCandidate(
				corpus,
				value,
				synthetic.siteTaxonomy,
				synthetic.site,
				synthetic.source,
			),
		}
	}
	const saltPhotos = () =>
		synthetic.corpus.albums.find((album) => album.legacyId === 'wp:album:1012')?.galleries[0]
			?.attachmentIds ?? []

	it('reports no folder photos when the attachments already hold them', () => {
		const attachments = saltPhotos()
		const { candidate } = withSaltGallery({
			attachmentIds: attachments,
			folderIds: [301],
			tag: null,
			folderAttachmentIds: attachments.slice(0, 1),
		})
		expect(candidate.report.filter((item) => item.detail.includes('of media folders'))).toEqual(
			[],
		)
	})

	it('takes the folder photos of a gallery without attachments and lists its tag photos left out', () => {
		const folderPhotos = saltPhotos()
		const tagOnly = 1101
		const { albumMap, candidate } = withSaltGallery({
			attachmentIds: [],
			folderIds: [301],
			tag: 'dusk',
			folderAttachmentIds: folderPhotos,
			tagAttachmentIds: [tagOnly],
		})
		expect(folderPhotos.length).toBeGreaterThan(0)
		expect(albumMap?.photoIds).toEqual(folderPhotos)
		expect(candidate.report).toContainEqual({
			entity: 'wp:album:1012',
			field: 'galleries[0]',
			action: 'review',
			detail: `photos ${tagOnly} of tag "dusk" not added: the gallery names media folders`,
		})
	})

	it('takes the photos of a gallery that names only a tag into the album', () => {
		const source = synthetic.corpus.albums.find((album) => album.legacyId === 'wp:album:1012')
		const tagged = source?.galleries[0]?.attachmentIds ?? []
		const corpus = {
			...synthetic.corpus,
			albums: synthetic.corpus.albums.map((album) =>
				album === source
					? {
							...album,
							galleries: [
								{
									attachmentIds: [],
									folderIds: [],
									tag: 'dusk',
									tagAttachmentIds: tagged,
								},
							],
						}
					: album,
			),
		}
		const tagMapping = buildFullMapping(
			{ ...synthetic.inputs, corpus },
			synthetic.site,
			synthetic.source,
		)
		expect(tagged.length).toBeGreaterThan(0)
		expect(
			tagMapping.albums.find((album) => album.legacyId === source?.legacyId)?.photoIds,
		).toEqual(tagged)
		expect(() =>
			buildImportCandidate(
				corpus,
				tagMapping,
				synthetic.siteTaxonomy,
				synthetic.site,
				synthetic.source,
			),
		).not.toThrow()
	})

	it('lists the tag photos a gallery of attachments leaves out of the album', () => {
		const leftOut = 1101
		const corpus = {
			...synthetic.corpus,
			albums: synthetic.corpus.albums.map((album) =>
				album.legacyId === 'wp:album:1012'
					? {
							...album,
							galleries: album.galleries.map((gallery, index) =>
								index === 0
									? {
											...gallery,
											tag: 'dusk',
											tagAttachmentIds: [...gallery.attachmentIds, leftOut],
										}
									: gallery,
							),
						}
					: album,
			),
		}
		const tagMapping = buildFullMapping(
			{ ...synthetic.inputs, corpus },
			synthetic.site,
			synthetic.source,
		)
		const candidate = buildImportCandidate(
			corpus,
			tagMapping,
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		expect(candidate.report).toContainEqual({
			entity: 'wp:album:1012',
			field: 'galleries[0]',
			action: 'review',
			detail: `photos ${leftOut} of tag "dusk" not added: the gallery names attachments`,
		})
		const albumMap = tagMapping.albums.find((album) => album.legacyId === 'wp:album:1012')
		expect(albumMap?.photoIds).not.toContain(leftOut)
	})
})

describe('inline images', () => {
	type Document = SyntheticInputs['corpus']['pages'][number]
	const withBody = (document: Document, ru: string, en: string): Document => ({
		...document,
		content: { ...document.content, value: { ...document.content.value, ru, en } },
	})
	const withAboutBody = (ru: string, en: string) => ({
		...synthetic.corpus,
		pages: synthetic.corpus.pages.map((page) =>
			page.legacyId === 'wp:page:1003' ? withBody(page, ru, en) : page,
		),
	})
	const image = (id: number) => `<img class="alignleft wp-image-${id}" src="photo-${id}.jpg" />`

	it('lists each inline image an article body loses as dropped', () => {
		const corpus = {
			...synthetic.corpus,
			articles: synthetic.corpus.articles.map((article) =>
				article.legacyId === 'wp:article:1030'
					? withBody(
							article,
							`Запись блога.\n\n${image(1107)}`,
							`A blog post.\n\n${image(1107)} ${image(1101)}`,
						)
					: article,
			),
		}
		const candidate = buildImportCandidate(
			corpus,
			mapping(),
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		const english = candidate.documents.find(
			(document) =>
				document.entry.data.translationKey === 'first-snow' &&
				document.entry.data.locale === 'en',
		)
		expect(english?.body).toBe('A blog post.')
		expect(
			candidate.report
				.filter(
					(item) => item.entity === 'wp:article:1030' && item.field === 'content.images',
				)
				.map((item) => `${item.action} ${item.detail}`),
		).toEqual([
			'drop inline image of attachment 1101 removed',
			'drop inline image of attachment 1107 removed',
		])
	})

	const restore = (placement: Record<string, string>): AboutMediaRef => ({
		ref: 'inline photo of the About page',
		legacyAttachmentId: 1106,
		disposition: 'restore',
		canonicalPhotoId: 'salt-dawn',
		stage: 'current-active',
		placement,
		reason: 'the portrait of the author',
		provenance: { source: 'owner-review' },
		reviewItems: [],
	})
	const restoredAbout = (placement: Record<string, string>) => {
		const corpus = withAboutBody(
			`Синтетическая страница.\n\n${image(1106)}${image(1107)}\n\nВторой абзац.`,
			`A synthetic page.\n\n${image(1106)}\n\nA second paragraph.`,
		)
		const decisions = {
			...synthetic.decisions,
			aboutMedia: { ...synthetic.decisions.aboutMedia!, inProse: [restore(placement)] },
		}
		return buildImportCandidate(
			corpus,
			buildFullMapping(
				{ ...synthetic.inputs, corpus, decisions },
				synthetic.site,
				synthetic.source,
			),
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
	}
	const about = (candidate: ReturnType<typeof build>, locale: string) =>
		candidate.documents.find(
			(document) =>
				document.entry.data.translationKey === 'about' &&
				document.entry.data.locale === locale,
		)

	it('puts a restored About photo before the block of its anchor as an MDX page', () => {
		const candidate = restoredAbout({ ru: 'Второй абзац' })
		expect(about(candidate, 'ru')).toMatchObject({
			format: 'mdx',
			body: 'Синтетическая страница.\n\n<WrapAround imageId="salt-dawn" />\n\nВторой абзац.',
		})
		// a locale without an anchor stays without the photo, listed for review
		expect(about(candidate, 'en')).toMatchObject({
			format: 'mdx',
			body: 'A synthetic page.\n\nA second paragraph.',
		})
		const rows = candidate.report
			.filter((item) => item.entity === 'wp:page:1003')
			.filter((item) => item.field === 'content.images' || item.field.endsWith('.restore'))
			.map((item) => `${item.field} ${item.action} ${item.detail}`)
		expect(rows).toEqual([
			'content.en.restore review photo salt-dawn restored without an anchor of en, which shows no image',
			'content.images drop inline image of attachment 1107 removed',
		])
		// a page without a restore stays Markdown
		expect(about(build(), 'ru')?.format).toBe('md')
	})

	type Media = SyntheticInputs['decisions']['documentMedia'][number]
	const media = (legacyId: string, restores: [number, Record<string, string>][]): Media => ({
		legacyId,
		inProseAttachmentIds: restores.map(([id]) => id),
		disposition: 'defer',
		reason: 'back into the text',
		restores: restores.map(([legacyAttachmentId, placement]) => ({
			legacyAttachmentId,
			placement,
			reviewItems: [],
		})),
		randomGalleries: [],
		reviewItems: [],
	})
	type Decisions = SyntheticInputs['decisions']
	const importWith = (changes: Partial<Decisions>, corpus = synthetic.corpus) =>
		buildFullDraftCandidate(
			{
				...synthetic.inputs,
				corpus,
				decisions: { ...synthetic.decisions, ...changes },
				// an entry for a photo the changed decisions leave out would stop the import
				photoEditorial: { ...synthetic.inputs.photoEditorial, photos: [] },
			},
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
	const bodyOf = (candidate: ReturnType<typeof build>, key: string, locale: string) => {
		const found = candidate.documents.find(
			({ entry }) => entry.data.translationKey === key && entry.data.locale === locale,
		)
		return found && { format: found.format, body: found.body }
	}
	// the attachments with this one a second upload of the pier
	const pierRepeated = (id: number): Decisions['attachments'] =>
		synthetic.decisions.attachments.map((entry) =>
			entry.legacyId === `wp:attachment:${id}`
				? {
						legacyId: entry.legacyId,
						action: 'exclude',
						duplicateOf: 'wp:attachment:1101',
						reason: 'the pier again',
						publicationIntent: 'draft',
						reviewItems: [],
					}
				: entry,
		)

	it('puts the photos of an ordinary page and of a course back into their texts', () => {
		// without `aboutMedia` the About page is an ordinary one
		const decisions = { ...synthetic.decisions }
		delete decisions.aboutMedia
		const candidate = buildFullDraftCandidate(
			{
				...synthetic.inputs,
				decisions: {
					...decisions,
					documentMedia: [
						media('wp:page:1003', [[1106, { ru: 'Синтетическая' }]]),
						media('wp:article:1030', [[1101, { ru: 'Запись', en: 'A blog' }]]),
					],
				},
			},
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		expect(bodyOf(candidate, 'about', 'ru')).toEqual({
			format: 'mdx',
			body: '<WrapAround imageId="salt-dawn" />\n\nСинтетическая страница.',
		})
		expect(bodyOf(candidate, 'first-snow', 'en')).toEqual({
			format: 'mdx',
			body: '<WrapAround imageId="harbor-pier" />\n\nA blog post.',
		})
	})

	it('stands a photo on the right where the decision says so', () => {
		const right = media('wp:article:1030', [[1101, { ru: 'Запись' }]])
		right.restores[0]!.position = 'right'
		expect(bodyOf(importWith({ documentMedia: [right] }), 'first-snow', 'ru')?.body).toBe(
			'<WrapAround imageId="harbor-pier" position="right" />\n\nЗапись блога.',
		)
	})

	it('puts a random gallery back as the block that draws from its folder', () => {
		const corpus = {
			...synthetic.corpus,
			articles: synthetic.corpus.articles.map((article) =>
				article.legacyId === 'wp:article:1030'
					? {
							...article,
							galleries: [
								{ attachmentIds: [1101], folderIds: [], tag: null },
								{
									attachmentIds: [1101],
									folderIds: [301],
									tag: null,
									dynamic: true as const,
									folderAttachmentIds: [1106, 1107, 1105],
								},
							],
						}
					: article,
			),
		}
		const random = media('wp:article:1030', [])
		random.randomGalleries = [
			{ position: 1, randomCount: 2, placement: { ru: 'Запись' }, reviewItems: [] },
		]
		const candidate = importWith({ documentMedia: [random] }, corpus)
		expect(bodyOf(candidate, 'first-snow', 'ru')).toEqual({
			format: 'mdx',
			body: "<Gallery images={['salt-dawn', 'salt-crust']} randomCount={2} />\n\nЗапись блога.",
		})
		const rows = (report: typeof candidate.report) =>
			report
				.filter(
					(item) => item.entity === 'wp:article:1030' && item.field === 'galleries[1]',
				)
				.map((item) => `${item.action} ${item.detail}`)
		expect(rows(candidate.report)).toEqual([
			'map random gallery restored: 2 of 2 photos at a time',
		])
		expect(
			rows(importWith({ documentMedia: [] }, corpus).report).some((row) =>
				row.includes('dynamic gallery of media folders 301, not expanded'),
			),
		).toBe(true)
	})

	it('puts a photo of two uploads at the place of each of them, one a locale', () => {
		const corpus = {
			...synthetic.corpus,
			articles: synthetic.corpus.articles.map((article) =>
				article.legacyId === 'wp:article:1030'
					? withBody(
							article,
							`${image(1101)}\n\nЗапись блога.`,
							`${image(1103)}\n\nA blog post.`,
						)
					: article,
			),
		}
		const candidate = importWith(
			{
				attachments: pierRepeated(1103),
				documentMedia: [
					media('wp:article:1030', [
						[1101, { ru: 'Запись' }],
						[1103, { en: 'A blog' }],
					]),
				],
			},
			corpus,
		)
		const block = '<WrapAround imageId="harbor-pier" />\n\n'
		expect(bodyOf(candidate, 'first-snow', 'ru')?.body).toBe(`${block}Запись блога.`)
		expect(bodyOf(candidate, 'first-snow', 'en')?.body).toBe(`${block}A blog post.`)
		const rows = candidate.report.filter((item) => item.entity === 'wp:article:1030')
		expect(rows.filter((item) => item.field === 'content.images')).toEqual([])
		expect(rows.find((item) => item.field === 'content.restores')?.detail).toBe(
			'attachment 1101, 1103 → photo harbor-pier before its anchor (en, ru)',
		)
	})

	it('counts a restore only where a body got its block', () => {
		const restored = (placement: Record<string, string>) =>
			importWith({
				documentMedia: [media('wp:article:1020', [[1106, placement]])],
			}).report.filter((item) => item.field === 'content.restores')
		// the English body of the published article waits for its translation
		expect(restored({ en: 'The first paragraph' })).toEqual([])
		expect(restored({ ru: 'Первый', en: 'The first paragraph' })).toMatchObject([
			{ detail: 'attachment 1106 → photo salt-dawn before its anchor (ru)' },
		])
	})

	it('shows the main photo where an album opens with its duplicate, as the cover too', () => {
		const album = importWith({
			attachments: pierRepeated(1106),
			documentMedia: [media('wp:article:1030', [[1101, { ru: 'Запись' }]])],
		}).snapshot.albums.find((entry) => entry.id === 'salt-flats')
		expect(album?.data.photoIds).toEqual(['harbor-pier', 'salt-crust'])
		expect(album?.data.coverId).toBe('harbor-pier')
	})

	it('does not publish a text that repeats an English reference but for a photo block', () => {
		const site = { ...synthetic.site, referenceLocale: 'en' }
		const corpus = withAboutBody('A synthetic page.', 'A synthetic page.')
		const decisions = {
			...synthetic.decisions,
			aboutMedia: {
				...synthetic.decisions.aboutMedia!,
				inProse: [restore({ en: 'A synthetic' })],
			},
		}
		const full = buildFullMapping(
			{ ...synthetic.inputs, corpus, decisions },
			site,
			synthetic.source,
		)
		const pages = full.documents.pages.map((page) => ({ ...page }))
		for (const page of pages) delete page.omittedBodies
		expect(() =>
			buildImportCandidate(
				corpus,
				{ ...full, documents: { articles: [], pages } },
				synthetic.siteTaxonomy,
				site,
				synthetic.source,
			),
		).toThrow('Cannot publish wp:page:1003: ru content still holds en text')
	})

	it('matches an anchor across emphasis and a link label as a reader sees them', () => {
		const corpus = withAboutBody(
			'Синтетическая страница.\n\nСнимаю <strong>горы</strong> и <a href="https://example.test/sea">море_синее</a> зимой.',
			'A synthetic page.',
		)
		const decisions = {
			...synthetic.decisions,
			aboutMedia: {
				...synthetic.decisions.aboutMedia!,
				inProse: [restore({ ru: 'горы и море_синее зимой' })],
			},
		}
		const candidate = buildImportCandidate(
			corpus,
			buildFullMapping(
				{ ...synthetic.inputs, corpus, decisions },
				synthetic.site,
				synthetic.source,
			),
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		)
		const body = about(candidate, 'ru')?.body ?? ''
		expect(body).toContain('**горы**')
		expect(body).toMatch(/<WrapAround imageId="salt-dawn" \/>\n\nСнимаю \*\*горы\*\* и \[/)
	})

	it('fails on an anchor the body of its locale lacks', () => {
		expect(() => restoredAbout({ ru: 'Второй абзац', en: 'A third paragraph' })).toThrow(
			'Restore of salt-dawn on wp:page:1003: the en body has no block with the anchor "A third paragraph"',
		)
	})
})

describe('line breaks of a plain text', () => {
	const text = 'First - line\r\n- second *line*  \n\n\nNext\nparagraph'

	it('keeps them in a description alone', () => {
		expect(serializeLegacyPlainText(text)).toBe(
			'First - line - second \\*line\\*\n\nNext paragraph',
		)
		expect(serializeLegacyPlainText(text, { keepLineBreaks: true })).toBe(
			'First - line\n- second \\*line\\*\n\nNext\nparagraph',
		)
		const breaks = 'One<br>two<br />\r\nthree<br/><br/>four'
		expect(serializeLegacyPlainText(breaks, { keepLineBreaks: true })).toBe(
			'One\ntwo\nthree\n\nfour',
		)
		expect(serializeLegacyPlainText(breaks)).not.toContain('One\n')
	})

	it('imports the description of a photo with them and its other texts in one line', () => {
		const field = { value: { ru: 'Раз\nдва', en: 'One\ntwo' }, missing: [] }
		const corpus = {
			...synthetic.corpus,
			photos: synthetic.corpus.photos.map((photo) =>
				photo.legacyId === 'wp:attachment:1101'
					? { ...photo, title: field, caption: field, alt: field, description: field }
					: photo,
			),
		}
		const photo = buildFullDraftCandidate(
			{ ...synthetic.inputs, corpus },
			synthetic.siteTaxonomy,
			synthetic.site,
			synthetic.source,
		).snapshot.photos.find((entry) => entry.id === 'harbor-pier')
		const oneLine = { ru: 'Раз два', en: 'One two' }
		expect(photo?.data).toMatchObject({
			title: oneLine,
			caption: oneLine,
			alt: oneLine,
			description: field.value,
		})
	})
})

it('names each link of an imported text to a page the new site will not have', () => {
	const urls: Record<string, string> = {
		'wp:article:1030': 'https://old.example.test/blog/first-snow/',
		'wp:page:1001': 'https://old.example.test/quotes/',
		'wp:page:1003': 'https://old.example.test/about/',
	}
	const withUrl = <T extends { legacyId: string; url: string }>(rows: T[]): T[] =>
		rows.map((row) => ({ ...row, url: urls[row.legacyId] ?? row.url }))
	const link = (href: string) => `<a href="${href}">x</a>`
	const hrefs = [
		'/quotes/',
		'https://old.example.test/quotes',
		'/tours/#top',
		'/?p=1001',
		'https://old.example.test/?page_id=1003',
		'/?attachment_id=99',
		'/?s=harbor',
		'/about/',
		'/',
		'#here',
		'https://elsewhere.example.test/quotes/',
	]
	const corpus = {
		...synthetic.corpus,
		pages: withUrl(synthetic.corpus.pages),
		articles: withUrl(synthetic.corpus.articles).map((article) =>
			article.legacyId === 'wp:article:1030'
				? {
						...article,
						content: {
							...article.content,
							value: {
								ru: `Запись ${hrefs.map(link).join(' ')}`,
								en: 'A blog post.',
							},
						},
					}
				: article,
		),
	}
	const report = (rules: SyntheticInputs['source']) =>
		buildFullDraftCandidate(
			{
				...synthetic.inputs,
				corpus,
				decisions: { ...synthetic.decisions, documentMedia: [] },
			},
			synthetic.siteTaxonomy,
			synthetic.site,
			rules,
		)
			.report.filter((item) => item.detail.startsWith('the link to'))
			.map((item) => `${item.entity} ${item.field} ${item.detail}`)
	const at = 'wp:article:1030 content.ru.links the link to'
	expect(report({ ...synthetic.source, roots: { albums: [], articles: [] } })).toEqual([
		`${at} /?attachment_id=99 leads to no page of the corpus`,
		`${at} /?p=1001 leads to wp:page:1001, which is not imported`,
		`${at} /quotes/ leads to wp:page:1001, which is not imported`,
		`${at} /tours/#top leads to no page of the corpus`,
		`${at} https://old.example.test/quotes leads to wp:page:1001, which is not imported`,
	])
})
