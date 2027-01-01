import path from 'node:path'

import { DERIVED_ALBUM_IDS, type Locale } from '@picasso-ai/astrum-scena/migration'

import { randomGallerySources, type RandomPools, widePhotoIds } from './content-inventory.ts'
import {
	attachmentLegacyId,
	type ContentDecisions,
	type ContentDecisionsInput,
	safeTextSchema,
	unknownFormatsMessage,
} from './decisions.ts'
import { articleFormats, type MappingRules } from './full-mapping.ts'
import {
	albumPhotoIds,
	imageSide,
	imageTag,
	inProseAttachmentIds,
	legacyDocumentBody,
	markdownBlocks,
	readableText,
} from './importer.ts'
import { referenceFirst, type SiteLanguages, translatedLocales } from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import { everyFolderPhotoIds } from './media.ts'
import { notNeededErrors } from './translations.ts'
import {
	GALLERY_SHORTCODE,
	type LegacyContent,
	type LegacyPhoto,
	randomPoolIds,
} from './wordpress/normalize.ts'

// a first decision contract over the whole corpus, for the owner to edit. It decides only what the
// corpus itself settles; anything else becomes an open `reviewItems` entry, which keeps
// `decisions:check` red until the owner removes it. It publishes nothing and never signs as the owner

type DraftAlbum = ContentDecisionsInput['albums'][number]
type DraftAttachment = ContentDecisionsInput['attachments'][number]
type DraftArticle = ContentDecisionsInput['articles'][number]
type DraftPage = ContentDecisionsInput['pages'][number]
type DraftMedia = ContentDecisionsInput['documentMedia'][number]
type DraftRestore = NonNullable<DraftMedia['restores']>[number]
type DraftRandomGallery = NonNullable<DraftMedia['randomGalleries']>[number]

const PROVENANCE = { source: 'decisions:draft' }

const review = (items: readonly string[]) => (items.length > 0 ? { reviewItems: [...items] } : {})

// --- Canonical IDs ----------------------------------------------------------

const CYRILLIC: Readonly<Record<string, string>> = {
	а: 'a',
	б: 'b',
	в: 'v',
	г: 'g',
	ґ: 'g',
	д: 'd',
	е: 'e',
	ё: 'e',
	є: 'ye',
	ж: 'zh',
	з: 'z',
	и: 'i',
	і: 'i',
	ї: 'yi',
	й: 'y',
	к: 'k',
	л: 'l',
	м: 'm',
	н: 'n',
	о: 'o',
	п: 'p',
	р: 'r',
	с: 's',
	т: 't',
	у: 'u',
	ў: 'u',
	ф: 'f',
	х: 'kh',
	ц: 'ts',
	ч: 'ch',
	ш: 'sh',
	щ: 'shch',
	ъ: '',
	ы: 'y',
	ь: '',
	э: 'e',
	ю: 'yu',
	я: 'ya',
}

// the Cyrillic letters that look like a Latin one, in either case
const LOOKALIKE: Readonly<Record<string, string>> = {
	а: 'a',
	в: 'b',
	е: 'e',
	ё: 'e',
	к: 'k',
	м: 'm',
	н: 'h',
	о: 'o',
	р: 'p',
	с: 'c',
	т: 't',
	у: 'y',
	х: 'x',
	і: 'i',
	ї: 'i',
	ѕ: 's',
	ј: 'j',
}

// a word that also has Latin letters holds a look-alike by a slip of the keyboard, not by its sound
const withLatinLookalikes = (name: string): string =>
	name.replace(/[\p{L}\p{M}\p{N}]+/gu, (word) =>
		/\p{Script=Latin}/u.test(word)
			? word.replace(/\p{Script=Cyrillic}/gu, (letter) => LOOKALIKE[letter] ?? letter)
			: word,
	)

// WordPress keeps a non-ASCII slug percent-encoded and cuts it by length, maybe inside a character; a
// slug that does not decode is no name at all
function decodeSlug(slug: string): string {
	const cutEnd = /%[0-9a-f]{0,2}$/i
	let text = slug
	while (text !== '') {
		try {
			return decodeURIComponent(text)
		} catch {
			if (!cutEnd.test(text)) return ''
			text = text.replace(cutEnd, '')
		}
	}
	return ''
}

const toId = (name: string): string =>
	withLatinLookalikes(name.normalize('NFC').toLowerCase())
		.replace(/\p{Script=Cyrillic}/gu, (letter) => CYRILLIC[letter] ?? ' ')
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')

const NON_ASCII = /[^\u0000-\u007f]/

type DraftId = { id: string; questions: string[] }

// gives each entity of one collection an ID of its own, with a question for the owner where the name
// did not settle it
function idAllocator(kind: string, reserved: readonly string[] = []) {
	const used = new Set(reserved)
	return (name: string, wordpressId: number): DraftId => {
		const base = toId(name)
		const questions: string[] = []
		if (base === '') questions.push(`the ${kind} has no name to take an ID from; choose one`)
		else if (NON_ASCII.test(name))
			questions.push(`the ID is transliterated from a non-ASCII name; confirm or change it`)
		const wanted = base === '' ? `${kind}-${wordpressId}` : base
		let id = wanted
		for (let suffix = 2; used.has(id); suffix += 1) id = `${wanted}-${suffix}`
		if (id !== wanted)
			questions.push(
				`the ID ${wanted} was taken, so this ${kind} got a number; confirm or change it`,
			)
		used.add(id)
		return { id, questions }
	}
}

// --- Photos -----------------------------------------------------------------

const fileName = (photo: LegacyPhoto): string => path.posix.basename(photo.file ?? '')

const photoName = (photo: LegacyPhoto): string => {
	const name = fileName(photo)
	return name === '' ? decodeSlug(photo.slug) : path.posix.parse(name).name
}

// the photo each later upload seems to repeat: the same file name and frame size. The bytes are not
// compared, since WordPress compresses each upload anew
function findDuplicates(photos: readonly LegacyPhoto[]): Map<string, LegacyPhoto> {
	const first = new Map<string, LegacyPhoto>()
	const duplicates = new Map<string, LegacyPhoto>()
	for (const photo of [...photos].sort((a, b) => a.wordpressId - b.wordpressId)) {
		const name = fileName(photo)
		if (name === '' || photo.width === null || photo.height === null) continue
		const key = JSON.stringify([name, photo.width, photo.height])
		const main = first.get(key)
		if (main) duplicates.set(photo.legacyId, main)
		else first.set(key, photo)
	}
	return duplicates
}

const TEXT_FIELDS = ['description', 'caption', 'alt'] as const

// the texts of a repeated upload that the main photo does not have, which go with the upload
const lostTexts = (photo: LegacyPhoto, main: LegacyPhoto): string[] =>
	TEXT_FIELDS.filter((field) =>
		Object.entries(photo[field].value).some(
			([locale, text]) =>
				text.trim() !== '' && text.trim() !== (main[field].value[locale] ?? '').trim(),
		),
	)

function draftAttachments(
	photos: readonly LegacyPhoto[],
	shown: ReadonlySet<number>,
	watermark: string | undefined,
): DraftAttachment[] {
	const allocate = idAllocator('photo')
	const isShown = (photo: LegacyPhoto) =>
		shown.has(photo.wordpressId) && photo.legacyId !== watermark
	const duplicates = findDuplicates(photos.filter(isShown))
	return photos.map((photo): DraftAttachment => {
		const { legacyId } = photo
		if (!isShown(photo))
			return {
				legacyId,
				action: 'exclude',
				reason:
					legacyId === watermark
						? 'the watermark of the old site'
						: 'no imported album or document shows it',
			}
		const main = duplicates.get(legacyId)
		if (main) {
			const lost = lostTexts(photo, main)
			return {
				legacyId,
				action: 'exclude',
				duplicateOf: main.legacyId,
				reason: `the same file name and frame size as ${main.legacyId}`,
				reviewItems: [
					`compare it with ${main.legacyId}: if they are the same photo, remove this item; if not, import it with an ID of its own${
						lost.length > 0
							? `. Its ${lost.join(', ')} differ from those of ${main.legacyId} and are not imported; keep what matters`
							: ''
					}`,
				],
			}
		}
		const { id, questions } = allocate(photoName(photo), photo.wordpressId)
		return {
			legacyId,
			action: 'import',
			canonical: { collection: 'photos', id },
			reason: 'an imported album or document shows it',
			...review(questions),
		}
	})
}

// --- Photo anchors ----------------------------------------------------------

const ANCHOR_WORDS = 6

const plainLine = (block: string): string =>
	readableText((block.split('\n')[0] ?? '').replace(/^(?:#{2,6}|-|\d+\.) /, ''))
		.replace(/\s+/g, ' ')
		.trim()

const hasText = (value: string): boolean => /[\p{L}\p{N}]/u.test(value)

// the start of a paragraph, long enough to occur in no other
function uniqueStart(blocks: readonly string[], index: number): string | undefined {
	const words = plainLine(blocks[index] ?? '').split(' ')
	const texts = blocks.map(readableText)
	const shortest = Math.min(ANCHOR_WORDS, words.length)
	const longer = words.slice(shortest - 1).map((_, extra) => shortest + extra)
	// a shorter start serves only where a longer one is not allowed in the contract
	const shorter = Array.from({ length: shortest - 1 }, (_, less) => shortest - 1 - less)
	return [...longer, ...shorter]
		.map((count) => words.slice(0, count).join(' '))
		.find(
			(start) =>
				hasText(start) &&
				safeTextSchema.safeParse(start).success &&
				texts.filter((text) => text.includes(start)).length === 1,
		)
}

// where the image tag of an attachment stands in a body, before the link around it when it has one
function imagePosition(body: string, attachmentId: number): number | undefined {
	const image = imageTag(body, attachmentId)
	if (!image) return undefined
	const before = body.slice(0, image.index)
	const link = [...before.matchAll(/<a\b[^>]*>/gi)].at(-1)
	return link && !/<\/a>/i.test(before.slice(link.index)) ? link.index : image.index
}

const MARKER = 'legacyphotoanchor'

export function photoAnchor(
	source: LegacyContent,
	locale: Locale,
	attachmentId: number,
): string | undefined {
	const position = imagePosition(source.content.value[locale] ?? '', attachmentId)
	return position === undefined ? undefined : anchorAt(source, locale, position)
}

// the anchor of a place of the legacy body in the text the import writes: the start of the paragraph it stood
// in, or of the next one when it stood alone or at the end. The marker goes through the same
// serialization as the text, so the place is the one the reader saw
function anchorAt(source: LegacyContent, locale: Locale, position: number): string | undefined {
	const body = source.content.value[locale] ?? ''
	const blocks = markdownBlocks(legacyDocumentBody(source, locale).markdown)
	const lines = blocks.map(plainLine)
	const marked: LegacyContent = {
		...source,
		content: {
			...source.content,
			value: {
				...source.content.value,
				[locale]: `${body.slice(0, position)} ${MARKER} ${body.slice(position)}`,
			},
		},
	}
	const markedBlocks = markdownBlocks(legacyDocumentBody(marked, locale).markdown)
	const at = markedBlocks.findIndex((block) => block.includes(MARKER))
	const own = markedBlocks[at]
	if (own === undefined) return undefined
	const isBeforeText = hasText(own.slice(own.indexOf(MARKER) + MARKER.length))
	const following = markedBlocks
		.slice(isBeforeText ? at : at + 1)
		.map((block) => block.replace(MARKER, ' '))
		.filter((block) => hasText(plainLine(block)))
	// the heading that repeats the title opens the marked text no longer, so it is still there
	const [first, second] = following
	const isTitleEcho = first?.startsWith('#') && !lines.includes(plainLine(first))
	const target = isTitleEcho ? second : first
	if (target === undefined || !lines.includes(plainLine(target))) return undefined
	// a line that occurs twice has no start of its own, and `uniqueStart` says so
	return uniqueStart(blocks, lines.indexOf(plainLine(target)))
}

function draftRestore(
	source: LegacyContent,
	legacyAttachmentId: number,
	locales: readonly Locale[],
	site: SiteLanguages,
): DraftRestore {
	const placement: Record<Locale, string> = {}
	const questions: string[] = []
	for (const locale of site.locales) {
		const isThere = new RegExp(`wp-image-${legacyAttachmentId}\\b`).test(
			source.content.value[locale] ?? '',
		)
		if (!isThere) continue
		if (!locales.includes(locale)) {
			questions.push(
				`the ${locale} text shows the photo too and waits for its translation; set placement.${locale} once it is translated, or leave the photo out of it`,
			)
			continue
		}
		const anchor = photoAnchor(source, locale, legacyAttachmentId)
		if (anchor === undefined)
			questions.push(
				`no paragraph of the ${locale} text after the photo has a start of its own; set placement.${locale} by hand or remove the restore`,
			)
		else placement[locale] = anchor
	}
	const isPlaced = Object.keys(placement).length > 0
	const position = imageSide(source.content, legacyAttachmentId)
	return {
		legacyAttachmentId,
		...(isPlaced ? { placement } : {}),
		...(position ? { position } : {}),
		...review(questions),
	}
}

// how many photos a random gallery of the old site showed at a time: a row of the core's gallery
const RANDOM_COUNT = 3

// the random galleries of a document the core can show: those with a wide photo to draw from
function draftRandomGalleries(
	source: LegacyContent,
	pools: RandomPools,
	locales: readonly Locale[],
	site: SiteLanguages,
): DraftRandomGallery[] {
	return randomGallerySources(source, pools)
		.filter(({ wideIds }) => wideIds.length > 0)
		.flatMap(({ position, wideIds }) => {
			const placement: Record<Locale, string> = {}
			const questions: string[] = []
			for (const locale of site.locales) {
				const shortcodes = [
					...(source.content.value[locale] ?? '').matchAll(GALLERY_SHORTCODE),
				]
				if (shortcodes.length === 0) continue
				// a text with galleries of its own per locale does not tell which one this is
				const shortcode =
					shortcodes.length === source.galleries.length ? shortcodes[position] : undefined
				const anchor =
					shortcode && locales.includes(locale)
						? anchorAt(source, locale, shortcode.index)
						: undefined
				if (anchor === undefined)
					questions.push(
						`the ${locale} text gives the random gallery no place of its own; set placement.${locale} by hand or remove the gallery`,
					)
				else placement[locale] = anchor
			}
			// only a text in a language the site does not have holds it
			if (Object.keys(placement).length === 0 && questions.length === 0) return []
			return [
				{
					position,
					randomCount: Math.min(RANDOM_COUNT, wideIds.length),
					...(Object.keys(placement).length > 0 ? { placement } : {}),
					...review(questions),
				},
			]
		})
}

// --- Documents --------------------------------------------------------------

// the inline photos of a document in the order its text shows them, that of the reference locale first
function inlineIds(source: LegacyContent, site: SiteLanguages): number[] {
	const ids = referenceFirst(site).flatMap((locale) =>
		[...(source.content.value[locale] ?? '').matchAll(/wp-image-(\d+)/g)].map((match) =>
			Number(match[1]),
		),
	)
	return [...new Set(ids)]
}

const galleryIds = (source: LegacyContent): number[] =>
	albumPhotoIds(source.galleries).sort((left, right) => left - right)

function draftMedia(
	source: LegacyContent,
	isImported: boolean,
	isInCorpus: (attachmentId: number) => boolean,
	pools: RandomPools,
	watermark: string | undefined,
	locales: readonly Locale[],
	site: SiteLanguages,
): DraftMedia[] {
	const gallery = galleryIds(source)
	const inProse = inProseAttachmentIds(source.content)
	const hasOwnPhotos = gallery.length > 0 || inProse.length > 0
	const ids = {
		legacyId: source.legacyId,
		...(gallery.length > 0 ? { galleryAttachmentIds: gallery } : {}),
		...(inProse.length > 0 ? { inProseAttachmentIds: inProse } : {}),
	}
	if (!isImported)
		return hasOwnPhotos
			? [{ ...ids, disposition: 'exclude', reason: 'the document is not imported' }]
			: []
	const inline = inlineIds(source, site).filter((id) => attachmentLegacyId(id) !== watermark)
	const lost = inline.filter((id) => !isInCorpus(id))
	const restores = inline.filter(isInCorpus).map((id) => draftRestore(source, id, locales, site))
	const randomGalleries = draftRandomGalleries(source, pools, locales, site)
	if (!hasOwnPhotos && randomGalleries.length === 0) return []
	const restoredAt = new Set(randomGalleries.map((item) => item.position))
	const left = albumPhotoIds(source.galleries.filter((_, index) => !restoredAt.has(index)))
	return [
		{
			...ids,
			disposition: 'defer',
			reason:
				left.length > 0
					? 'the galleries of the text are left for later'
					: restores.length + randomGalleries.length > 0
						? randomGalleries.length > 0
							? 'the photos and the random galleries return to the text'
							: 'the inline photos return to the text'
						: 'the text goes without its inline images',
			...(restores.length > 0 ? { restores } : {}),
			...(randomGalleries.length > 0 ? { randomGalleries } : {}),
			...review([
				...(left.length > 0
					? [
							`the text loses its galleries (${left.length} photos); decide whether to restore some of them, add an album or leave them out`,
						]
					: []),
				...(lost.length > 0
					? [
							`the corpus lacks the inline photos ${lost.join(', ')}, so the text goes without them`,
						]
					: []),
			]),
		},
	]
}

// a photo a text shows by its duplicate too stands once: a later place of it in the same locale is a
// question, since the two may turn out to be different photos
function onePlaceEach(media: DraftMedia, duplicateOf: ReadonlyMap<string, string>): DraftMedia {
	if (!media.restores) return media
	const anchors = new Map<string, string>()
	const restores = media.restores.map((restore) => {
		const legacyId = attachmentLegacyId(restore.legacyAttachmentId)
		const photo = duplicateOf.get(legacyId) ?? legacyId
		const repeated: string[] = []
		const placement: Record<Locale, string> = {}
		for (const [locale, anchor] of Object.entries(restore.placement ?? {})) {
			if (anchor === undefined) continue
			const key = `${locale} ${photo}`
			const first = anchors.get(key) ?? anchor
			anchors.set(key, first)
			if (first === anchor) placement[locale] = anchor
			else
				repeated.push(
					`the ${locale} text shows the same photo before "${first}" already; if they are one photo, leave this place out, if not, set placement.${locale} to "${anchor}"`,
				)
		}
		if (repeated.length === 0) return restore
		return {
			legacyAttachmentId: restore.legacyAttachmentId,
			...(restore.position ? { position: restore.position } : {}),
			...(Object.keys(placement).length > 0 ? { placement } : {}),
			...review([...(restore.reviewItems ?? []), ...repeated]),
		}
	})
	return { ...media, restores }
}

// a random gallery shows no more photos than its pool holds once repeated uploads count as one
function withinPools(
	media: DraftMedia,
	source: LegacyContent | undefined,
	pools: RandomPools,
	attachments: readonly DraftAttachment[],
): DraftMedia {
	if (!media.randomGalleries || !source) return media
	const photoOf = new Map(
		attachments.map(({ action, duplicateOf, legacyId }) => [
			legacyId,
			action === 'import' ? legacyId : duplicateOf,
		]),
	)
	const sizes = new Map(
		randomGallerySources(source, pools).map(({ position, wideIds }) => [
			position,
			new Set(wideIds.flatMap((id) => photoOf.get(attachmentLegacyId(id)) ?? [])).size,
		]),
	)
	return {
		...media,
		randomGalleries: media.randomGalleries.map((gallery) => ({
			...gallery,
			// a pool without an importable photo keeps 1, and `decisions:check` names it
			randomCount: Math.max(
				1,
				Math.min(gallery.randomCount, sizes.get(gallery.position) ?? 0),
			),
		})),
	}
}

// --- Contract ---------------------------------------------------------------

const PUBLISHED = 'publish'
const UNFINISHED = new Set(['draft', 'pending', 'auto-draft'])

type Verdict = { isImported: boolean; reason: string; questions: string[] }

// a document of the old site by its WordPress status: a public one is imported, an unfinished one is
// not, and a private, scheduled or password-protected one is left out with a question
function verdictOf(source: LegacyContent, kind: string): Verdict {
	if (source.status === PUBLISHED && source.protected)
		return {
			isImported: false,
			reason: `the old site showed the ${kind} only with a password`,
			questions: [`the ${kind} was behind a password; confirm that it stays out`],
		}
	if (source.status === PUBLISHED)
		return { isImported: true, reason: `a published ${kind} of the old site`, questions: [] }
	const reason = `the old site did not show the ${kind} to everyone`
	if (UNFINISHED.has(source.status))
		return { isImported: false, reason: `an unfinished ${kind} of the old site`, questions: [] }
	return {
		isImported: false,
		reason,
		questions: [`the ${kind} was private or scheduled; confirm that it stays out`],
	}
}

export type DraftInputs = {
	corpus: NormalizedCorpus
	rules: MappingRules
	site: SiteLanguages
}

export function draftDecisions({ corpus, rules, site }: DraftInputs): ContentDecisionsInput {
	const { skipped, unknown } = articleFormats(corpus, rules)
	if (unknown.length > 0) throw new Error(unknownFormatsMessage(unknown))

	const known = new Set(corpus.photos.map((photo) => photo.legacyId))
	const isInCorpus = (id: number): boolean => known.has(attachmentLegacyId(id))
	const shown = new Set<number>()
	const documents: { source: LegacyContent; isImported: boolean; locales: readonly Locale[] }[] =
		[]

	const albumId = idAllocator('album', DERIVED_ALBUM_IDS)
	const albums = corpus.albums.map((album): DraftAlbum => {
		const { legacyId } = album
		if (legacyId === rules.anchors.dynamicAlbum)
			return {
				legacyId,
				action: 'transform',
				reason: 'the core derives this album from the photos',
			}
		const members = albumPhotoIds(album.galleries)
		const present = members.filter(isInCorpus)
		const missing = members.filter((id) => !isInCorpus(id))
		if (present.length === 0)
			return {
				legacyId,
				action: 'exclude',
				reason: 'the album shows no photo of the corpus',
				reviewItems: ['the album has no photos to import; confirm that it stays out'],
			}
		for (const id of present) shown.add(id)
		const { id, questions } = albumId(decodeSlug(album.slug), album.wordpressId)
		return {
			legacyId,
			action: 'import',
			canonical: { collection: 'albums', id },
			reason: 'an album with photos',
			...(missing.length > 0 ? { missingAttachments: missing } : {}),
			...review([
				...questions,
				...(album.status === PUBLISHED
					? []
					: ['the old site did not publish this album; confirm the import']),
				...(album.protected
					? ['the old site showed this album only with a password; confirm the import']
					: []),
				...(missing.length > 0
					? [
							`the corpus lacks the photos ${missing.join(', ')}; confirm that the album goes without them`,
						]
					: []),
			]),
		}
	})

	// the locales whose text the import takes from the corpus, so a photo can be placed in them
	const addDocument = (
		source: LegacyContent,
		isImported: boolean,
		locales: readonly Locale[],
	) => {
		if (isImported)
			for (const id of [
				...galleryIds(source),
				// a gallery of every folder names no photo, so it imports none
				...source.galleries.flatMap((gallery) => randomPoolIds(gallery, [])),
				...inProseAttachmentIds(source.content),
			])
				shown.add(id)
		documents.push({ source, isImported, locales })
	}

	const articleId = idAllocator('article')
	const articles = corpus.articles.map((article): DraftArticle => {
		const { legacyId } = article
		const format = skipped.get(legacyId)
		const verdict = verdictOf(article, 'article')
		if (format !== undefined || !verdict.isImported) {
			addDocument(article, false, [])
			return {
				legacyId,
				action: 'exclude',
				reason:
					format === undefined
						? verdict.reason
						: 'postFormats of the migration source config skips its post format',
				translationAction: 'exclude',
				...(format === undefined ? review(verdict.questions) : {}),
			}
		}
		const { id, questions } = articleId(decodeSlug(article.slug), article.wordpressId)
		const canonical = { collection: 'articles' as const, id }
		const translation = translationOf(article, canonical, corpus, site)
		addDocument(
			article,
			true,
			translation.translationAction === 'translate' ? [site.referenceLocale] : site.locales,
		)
		return {
			legacyId,
			action: 'import',
			canonical,
			reason: verdict.reason,
			...translation,
			...review(questions),
		}
	})

	const rootSlugs = new Set([...rules.roots.albums, ...rules.roots.articles].map((r) => r.page))
	const rootPages = new Set(
		[...rootSlugs].map((slug) => corpus.pages.find((page) => page.slug === slug)?.legacyId),
	)
	const pageId = idAllocator('page')
	const pages = corpus.pages.map((page): DraftPage => {
		const { legacyId } = page
		const isRoot = rootPages.has(legacyId)
		const verdict = verdictOf(page, 'page')
		if (isRoot || !verdict.isImported) {
			addDocument(page, false, [])
			return {
				legacyId,
				action: 'exclude',
				reason: isRoot ? 'the core builds the page of this section' : verdict.reason,
				...(isRoot ? {} : review(verdict.questions)),
			}
		}
		const { id, questions } = pageId(decodeSlug(page.slug), page.wordpressId)
		addDocument(page, true, site.locales)
		return {
			legacyId,
			action: 'import',
			canonical: { collection: 'pages', id },
			reason: verdict.reason,
			reviewItems: [...questions, 'decide whether the new site needs this page'],
		}
	})

	const attachments = draftAttachments(corpus.photos, shown, rules.anchors.watermark)
	const sources = new Map(
		[...corpus.articles, ...corpus.pages].map((source) => [source.legacyId, source]),
	)
	const duplicateOf = new Map(
		attachments.flatMap((entry) =>
			entry.duplicateOf === undefined ? [] : [[entry.legacyId, entry.duplicateOf] as const],
		),
	)
	const isShown = new Set(
		attachments
			.filter((entry) => entry.action === 'import' || entry.duplicateOf !== undefined)
			.map((entry) => entry.legacyId),
	)
	const pools: RandomPools = {
		wide: widePhotoIds(corpus.photos),
		// without a photo the draft imports there is no gallery to propose
		everyFolder: everyFolderPhotoIds(rules, corpus, duplicateOf).filter((id) =>
			isShown.has(attachmentLegacyId(id)),
		),
	}
	const documentMedia = documents.flatMap(({ source, isImported, locales }) =>
		draftMedia(source, isImported, isInCorpus, pools, rules.anchors.watermark, locales, site),
	)

	return {
		version: 1,
		albums,
		attachments,
		articles,
		pages,
		extraMasters: {
			count: 0,
			action: 'defer',
			reason: 'the masters are not matched yet',
			provenance: PROVENANCE,
		},
		documentMedia: documentMedia.map((media) =>
			withinPools(
				onePlaceEach(media, duplicateOf),
				sources.get(media.legacyId),
				pools,
				attachments,
			),
		),
		ownerDecisions: {
			publishedSubset: [],
			favorites: [],
			heroSlides: { status: 'deferred', reason: 'chosen after the import' },
			provenance: PROVENANCE,
		},
	}
}

// a text of every locale needs no translation; on a site of several it must be the article's own in
// each, by the rule `decisions:check` applies
function translationOf(
	article: LegacyContent,
	canonical: NonNullable<ContentDecisions['articles'][number]['canonical']>,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
): Pick<DraftArticle, 'provenance' | 'translationAction'> {
	if (translatedLocales(site).length === 0) return { translationAction: 'not-needed' }
	const candidate: ContentDecisions['articles'][number] = {
		legacyId: article.legacyId,
		action: 'import',
		canonical,
		reason: 'a candidate',
		publicationIntent: 'draft',
		reviewItems: [],
		translationAction: 'not-needed',
	}
	return notNeededErrors({ articles: [candidate] }, corpus, site).length > 0
		? { translationAction: 'translate' }
		: {
				translationAction: 'not-needed',
				provenance: {
					...PROVENANCE,
					note: 'the corpus holds a text of its own in every locale',
				},
			}
}
