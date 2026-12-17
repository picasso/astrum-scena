import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadSyntheticInputs, type SyntheticInputs } from './__fixtures__/migration/site.ts'
import { removeDir } from './__fixtures__/wordpress/dump.ts'
import type { AboutMediaRef } from './decisions.ts'
import { buildFullMapping } from './full-mapping.ts'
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
			aboutMedia: { ...synthetic.decisions.aboutMedia, inProse: [restore(placement)] },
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

	it('matches an anchor across emphasis and a link label as a reader sees them', () => {
		const corpus = withAboutBody(
			'Синтетическая страница.\n\nСнимаю <strong>горы</strong> и <a href="https://example.test/sea">море_синее</a> зимой.',
			'A synthetic page.',
		)
		const decisions = {
			...synthetic.decisions,
			aboutMedia: {
				...synthetic.decisions.aboutMedia,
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
