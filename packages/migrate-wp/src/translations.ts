import { createHash } from 'node:crypto'

import {
	extractLegacyLinks,
	kebabIdSchema,
	type Locale,
	SHA256_HEX_PATTERN,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import type { ContentDecisions } from './decisions.ts'
import { serializeLegacyMarkdown } from './importer.ts'
import {
	isUntranslated,
	type SiteLanguages,
	translatedLocales,
	untranslatedLetters,
} from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import type { LegacyContent } from './wordpress/normalize.ts'

// owner-approved translated title/excerpt/body for article sources whose legacy translation is
// unreliable (byte-equal to the reference text or written in its script). A full re-import applies an
// entry only once the owner approved it and its source digest is still fresh, so an unconfirmed or
// outdated translation never materializes
//
// invariants (schema plus `reconcileTranslations`): the keys cover the decision translate-set
// exactly; `translated + excluded + not-needed` equals the number of article sources;
// sourceLegacyId and targetCollection agree with the decision; the digest matches the current
// sanitized reference body; an approved entry carries owner provenance and non-empty text. A draft
// may be empty
//
// `reviewedByOwner` is never set by a model: only the owner approves, by editing the data file

// `import-translations.yaml` of the migration data is an import-only overlay: only the importer and
// the migration tooling read it, never the site's build. The authoritative working-mode text is
// `src/content/*.<locale>.md(x)`; this file is the migration source a re-import injects. An entry
// translates the site's reference locale into one other locale, and holds its text under the key of
// that locale

// an approved translation must record a deliberate owner act, not an arbitrary string. Mirrors the
// decision contract's `OWNER_PROVENANCE_SOURCES`, but translating is a separate editorial act, so
// its only source is `owner-review`
export const TRANSLATION_OWNER_PROVENANCE_SOURCES = new Set(['owner-review'])

const reviewStatusSchema = z.enum(['draft', 'approved'])

const translationProvenanceSchema = z
	.object({
		source: z.string().min(1),
		note: z.string().min(1).optional(),
	})
	.strict()

const translationTextSchema = z
	.object({
		title: z.string(),
		excerpt: z.string().optional(),
		body: z.string(),
	})
	.strict()

const translationReviewSchema = z
	.object({
		status: reviewStatusSchema,
		reviewedByOwner: z.boolean(),
		provenance: translationProvenanceSchema.optional(),
	})
	.strict()

export type TranslationText = z.infer<typeof translationTextSchema>

// an entry as the importer reads it: the text of the target locale's key is its `text`
export type TranslationEntry = {
	// the target document's translationKey (its canonical id)
	key: string
	sourceLegacyId: string
	targetCollection: 'articles' | 'courses'
	sourceLocale: Locale
	targetLocale: Locale
	// sha256 of the source's sanitized reference body; an edit of it makes the entry stale in reconcile
	sourceDigest: string
	review: z.infer<typeof translationReviewSchema>
	text: TranslationText
}

export type Translations = {
	version: 1
	translations: TranslationEntry[]
}

type RawEntry = Omit<TranslationEntry, 'text'> & Record<string, unknown>

const translationEntrySchemaFor = ({ locales, referenceLocale }: SiteLanguages) => {
	const targets = locales.filter((locale) => locale !== referenceLocale)
	return z
		.object({
			key: kebabIdSchema,
			sourceLegacyId: z.string().min(1),
			targetCollection: z.enum(['articles', 'courses']),
			sourceLocale: z.literal(referenceLocale, {
				error: `sourceLocale must be the site's reference locale "${referenceLocale}"`,
			}),
			targetLocale: z.string().refine((locale) => targets.includes(locale), {
				message: `targetLocale must be a locale of the site other than the reference one: [${targets.join(', ')}]`,
			}),
			sourceDigest: z
				.string()
				.regex(SHA256_HEX_PATTERN, 'sourceDigest must be a sha256 hex digest'),
			review: translationReviewSchema,
			...Object.fromEntries(
				targets.map((locale) => [locale, translationTextSchema.optional()]),
			),
		})
		.strict()
		.superRefine((value, context) => {
			const entry = value as RawEntry
			const text = entry[entry.targetLocale] as TranslationText | undefined
			const other = targets.filter(
				(locale) => locale !== entry.targetLocale && entry[locale] !== undefined,
			)
			if (other.length > 0) {
				context.addIssue({
					code: 'custom',
					message: `only the target locale "${entry.targetLocale}" carries text`,
					path: [other[0]!],
				})
			}
			if (!text) {
				context.addIssue({
					code: 'custom',
					message: `the text of the target locale "${entry.targetLocale}" is missing`,
					path: [entry.targetLocale],
				})
				return
			}
			const approved = entry.review.status === 'approved'
			// status and `reviewedByOwner` are one axis: a flagged draft would let the importer apply
			// an unconfirmed translation
			if (approved !== entry.review.reviewedByOwner) {
				context.addIssue({
					code: 'custom',
					message: 'review.reviewedByOwner must be true exactly when status is approved',
					path: ['review', 'reviewedByOwner'],
				})
			}
			if (approved) {
				if (!entry.review.provenance) {
					context.addIssue({
						code: 'custom',
						message: 'approved translation requires owner provenance',
						path: ['review', 'provenance'],
					})
				}
				if (!text.title.trim()) {
					context.addIssue({
						code: 'custom',
						message: 'approved translation requires a non-empty title',
						path: [entry.targetLocale, 'title'],
					})
				}
				if (!text.body.trim()) {
					context.addIssue({
						code: 'custom',
						message: 'approved translation requires a non-empty body',
						path: [entry.targetLocale, 'body'],
					})
				}
			}
		})
		.transform((value): TranslationEntry => {
			const entry = value as RawEntry
			return {
				key: entry.key,
				sourceLegacyId: entry.sourceLegacyId,
				targetCollection: entry.targetCollection,
				sourceLocale: entry.sourceLocale,
				targetLocale: entry.targetLocale,
				sourceDigest: entry.sourceDigest,
				review: entry.review,
				text: entry[entry.targetLocale] as TranslationText,
			}
		})
}

export const translationsSchemaFor = (site: SiteLanguages) =>
	z
		.object({
			version: z.literal(1),
			translations: z.array(translationEntrySchemaFor(site)),
		})
		.strict()

export function parseTranslations(value: unknown, site: SiteLanguages): Translations {
	return translationsSchemaFor(site).parse(value)
}

const referenceBody = (source: LegacyContent, referenceLocale: Locale): string =>
	serializeLegacyMarkdown(source.content.value[referenceLocale] ?? '', {
		title: source.title.value[referenceLocale] ?? '',
	})

// hashes the reference body exactly as the importer materializes it, so it is the freshness anchor:
// any edit of it makes every translation of that source stale
export function sanitizedSourceDigest(source: LegacyContent, referenceLocale: Locale): string {
	return createHash('sha256').update(referenceBody(source, referenceLocale), 'utf8').digest('hex')
}

// --- Verification -----------------------------------------------------------
//
// editorial checks of one entry's text against the sanitized reference body. A `blocking` issue makes the
// translation unpublishable (the importer fails closed on an approved entry); `advisory` issues only reach the
// review packet, because they are heuristics where an automatic failure would misfire

export type TranslationIssueField = 'title' | 'excerpt' | 'body'
export type TranslationIssueSeverity = 'blocking' | 'advisory'

export type TranslationIssue = {
	field: TranslationIssueField
	code: string
	severity: TranslationIssueSeverity
	detail: string
}

// only Latin markers: placeholders in the reference language already fail the reference-text check
const PLACEHOLDER_PATTERN = /\b(?:TODO|TBD|FIXME|XXX|WIP|lorem ipsum|placeholder)\b/i
const LEGACY_LINK_PLACEHOLDER_PATTERN = /\\?\[(?:removed-link|removed-uri)\\?\]/i
// a WordPress shortcode is a known tag or the `[tag attr = ...]` form; Markdown links pass unless
// their text starts with a known tag name (`[gallery](…)`, `[caption][ref]`), which is flagged too
const KNOWN_SHORTCODE_PATTERN =
	/\[\/?(?:gallery|caption|embed|audio|video|playlist|vc_[a-z_]+|et_pb_[a-z_]+|contact-form-7)\b/i
const ATTR_SHORTCODE_PATTERN = /\[[a-z_][\w-]*\s+[\w-]+\s*=/i
// presentational markup must not leak into a translated body. Matches any tag, including custom
// elements (`<x-widget …>`) and namespaced ones (`<svg:path …>`), but not autolinks
// (`<https://…>`, `<a@example.com>`): a tag name must be followed by `>`, `/` or whitespace, where an
// autolink has `//` or `@`. `a < b` passes because a letter must follow `<` directly
const HTML_TAG_PATTERN = /(?<!\]\()<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*)?\/?>/i
// the captured part may hold `<dest>` and a title
const MARKDOWN_LINK_PATTERN = /\[[^\]]*\]\(([^)]*)\)/g
const REFERENCE_LINK_PATTERN = /^[ \t]*\[[^\]]+\]:\s*(\S+)/gm
// `data:` needs a MIME form (`data:type/…`) so prose like "the data: analysis" passes;
// javascript: and vbscript: never occur in normal text
const DANGEROUS_URI_PATTERN = /(?:javascript|vbscript):|data:[a-z]+\//i
const NUMBER_PATTERN = /\d+(?:[.,]\d+)?/g

// strips the optional `<…>` wrapper and title from a link's `(...)` part; the `<…>` form legally
// allows spaces in the destination, so callers check only its scheme
function extractLinkDestination(inner: string): string {
	const trimmed = inner.trim()
	if (trimmed.startsWith('<')) {
		const end = trimmed.indexOf('>')
		return end === -1 ? trimmed.slice(1) : trimmed.slice(1, end)
	}
	return trimmed.split(/\s/)[0] ?? ''
}

// allowlist: relative, anchor, http(s) and mailto targets only
function isUnsafeLinkTarget(inner: string): boolean {
	const dest = extractLinkDestination(inner).trim()
	return !dest || !/^(?:https?:\/\/|\/|#|mailto:)/i.test(dest)
}

function multisetOf(values: string[]): Map<string, number> {
	const counts = new Map<string, number>()
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
	return counts
}

export function verifyTranslation(
	entry: TranslationEntry,
	sanitizedReferenceBody: string,
): TranslationIssue[] {
	const issues: TranslationIssue[] = []
	const { text } = entry
	const target = entry.targetLocale
	const fields: { field: TranslationIssueField; value: string; required: boolean }[] = [
		{ field: 'title', value: text.title, required: true },
		{ field: 'excerpt', value: text.excerpt ?? '', required: false },
		{ field: 'body', value: text.body, required: true },
	]
	const untranslatedScript = untranslatedLetters(entry.sourceLocale, target)

	for (const { field, value, required } of fields) {
		const trimmed = value.trim()
		if (!trimmed) {
			if (required) {
				issues.push({
					field,
					code: 'empty',
					severity: 'blocking',
					detail: `${target} ${field} is empty`,
				})
			}
			continue
		}
		if (untranslatedScript?.test(value)) {
			issues.push({
				field,
				code: 'reference-script',
				severity: 'blocking',
				detail: `${target} ${field} contains letters of the reference language ${entry.sourceLocale}`,
			})
		}
		if (PLACEHOLDER_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'placeholder',
				severity: 'blocking',
				detail: `${target} ${field} contains a placeholder marker`,
			})
		}
		if (LEGACY_LINK_PLACEHOLDER_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'legacy-link-placeholder',
				severity: 'blocking',
				detail: `${target} ${field} contains a legacy removed-link marker`,
			})
		}
		if (KNOWN_SHORTCODE_PATTERN.test(value) || ATTR_SHORTCODE_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'legacy-shortcode',
				severity: 'blocking',
				detail: `${target} ${field} contains a legacy shortcode`,
			})
		}
		if (HTML_TAG_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'raw-html',
				severity: 'blocking',
				detail: `${target} ${field} contains raw HTML or script markup`,
			})
		}
		// both inline links and reference definitions must point at a safe target
		for (const pattern of [MARKDOWN_LINK_PATTERN, REFERENCE_LINK_PATTERN]) {
			for (const match of value.matchAll(pattern)) {
				const url = match[1] ?? ''
				if (isUnsafeLinkTarget(url)) {
					issues.push({
						field,
						code: 'unsafe-link',
						severity: 'blocking',
						detail: `${target} ${field} has an unsafe or malformed link target "${url}"`,
					})
				}
			}
		}
		// catch-all for dangerous schemes in any form: a `<javascript:…>` autolink or plain text would
		// otherwise slip past the link checks above
		if (DANGEROUS_URI_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'unsafe-link',
				severity: 'blocking',
				detail: `${target} ${field} contains a dangerous URL scheme (javascript:/vbscript:/data:)`,
			})
		}
	}

	// a body equal to the reference source is a copy, not a translation
	if (text.body.trim() && text.body.trim() === sanitizedReferenceBody.trim()) {
		issues.push({
			field: 'body',
			code: 'insufficient-difference',
			severity: 'blocking',
			detail: `${target} body is identical to the ${entry.sourceLocale} source`,
		})
	}

	const referenceLinks = extractLegacyLinks(sanitizedReferenceBody).occurrences
	const targetLinks = extractLegacyLinks(text.body).occurrences
	if (referenceLinks.length !== targetLinks.length) {
		issues.push({
			field: 'body',
			code: 'link-count',
			severity: 'blocking',
			detail: `${target} body has ${targetLinks.length} links; the ${entry.sourceLocale} source has ${referenceLinks.length}`,
		})
	} else {
		const mismatches = referenceLinks
			.map((link, index) => ({
				ordinal: index + 1,
				reference: link.rawHref,
				translated: targetLinks[index]?.rawHref ?? '',
			}))
			.filter((link) => link.reference !== link.translated)
		if (mismatches.length > 0) {
			issues.push({
				field: 'body',
				code: 'link-target-parity',
				severity: 'blocking',
				detail: `${target} link destinations differ from the ${entry.sourceLocale} source: ${mismatches
					.map((link) => `#${link.ordinal} "${link.reference}" → "${link.translated}"`)
					.join(', ')}`,
			})
		}
	}

	// advisory only: reformatting such as "24-70mm" or "f/2.8" makes number parity misfire
	if (text.body.trim()) {
		const referenceNumbers = multisetOf(sanitizedReferenceBody.match(NUMBER_PATTERN) ?? [])
		const targetNumbers = multisetOf(text.body.match(NUMBER_PATTERN) ?? [])
		const missing = [...referenceNumbers.entries()]
			.filter(([token, count]) => (targetNumbers.get(token) ?? 0) < count)
			.map(([token]) => token)
		if (missing.length > 0) {
			issues.push({
				field: 'body',
				code: 'number-parity',
				severity: 'advisory',
				detail: `Numbers present in the ${entry.sourceLocale} source are missing in ${target}: ${missing.join(', ')}`,
			})
		}
	}

	return issues
}

// --- Reconciliation ---------------------------------------------------------
//
// joins contract, decisions and corpus; collects every error rather than stopping at the first, so
// one checker run reports the whole drift

export type TranslationCounts = {
	translated: number
	excluded: number
	notNeeded: number
	total: number
	approved: number
}

// a stale source digest is kept apart from the other errors: the review still renders over it, so the
// owner sees the old translation next to the changed source, while the check and the import fail on it
export type TranslationReport = {
	errors: string[]
	stale: string[]
	counts: TranslationCounts
}

export const translationFailures = (report: TranslationReport): string[] => [
	...report.errors,
	...report.stale,
]

type ExpectedTarget = { legacyId: string; targetCollection: 'articles' | 'courses' }

// an article transformed into a course targets `courses`, taken from its canonical collection
export function expectedTranslationTargets(
	decisions: ContentDecisions,
): Map<string, ExpectedTarget> {
	const expected = new Map<string, ExpectedTarget>()
	for (const article of decisions.articles) {
		if (article.action === 'exclude' || article.translationAction !== 'translate') continue
		const canonical = article.canonical
		if (!canonical) continue
		expected.set(canonical.id, {
			legacyId: article.legacyId,
			targetCollection: canonical.collection === 'courses' ? 'courses' : 'articles',
		})
	}
	return expected
}

// `not-needed` is not taken on trust: a legacy translation often had only a translated title over a copy
// of the reference body. `missing` cannot tell, because qTranslate put a copy into the translated slot,
// so each translated body must be non-empty, free of reference text and differ from the reference body
export function notNeededErrors(
	decisions: Pick<ContentDecisions, 'articles'>,
	corpus: Pick<NormalizedCorpus, 'articles'>,
	site: SiteLanguages,
): string[] {
	const articleByLegacyId = new Map(corpus.articles.map((entry) => [entry.legacyId, entry]))
	return decisions.articles.flatMap((article) => {
		if (article.translationAction !== 'not-needed') return []
		const source = article.canonical ? articleByLegacyId.get(article.legacyId) : undefined
		if (!source)
			return [
				`translations: not-needed article "${article.legacyId}" is absent from the corpus; cannot verify its translated body`,
			]
		const reference = referenceBody(source, site.referenceLocale)
		return translatedLocales(site).flatMap((locale) => {
			const body = serializeLegacyMarkdown(source.content.value[locale] ?? '', {
				title: source.title.value[locale] ?? '',
			})
			const isGenuine =
				body.trim() &&
				body !== reference &&
				!isUntranslated(body, reference, site.referenceLocale, locale)
			return isGenuine
				? []
				: [
						`translations: not-needed article "${article.legacyId}" has no genuine standalone ${locale} body (empty, ${site.referenceLocale} text, or byte-equal to it); reclassify translationAction to translate`,
					]
		})
	})
}

export function reconcileTranslations(
	input: Translations,
	decisions: ContentDecisions,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
): TranslationReport {
	const errors: string[] = []
	const stale: string[] = []
	const expected = expectedTranslationTargets(decisions)
	const articleByLegacyId = new Map(corpus.articles.map((entry) => [entry.legacyId, entry]))

	// the keys must cover the translate-set exactly: no gaps, extras or duplicates
	const seen = new Set<string>()
	for (const entry of input.translations) {
		if (seen.has(entry.key)) {
			errors.push(`translations: duplicate key "${entry.key}"`)
			continue
		}
		seen.add(entry.key)
		const target = expected.get(entry.key)
		if (!target) {
			errors.push(`translations: key "${entry.key}" is not in the decision translate-set`)
			continue
		}
		if (entry.sourceLegacyId !== target.legacyId) {
			errors.push(
				`translations "${entry.key}": sourceLegacyId "${entry.sourceLegacyId}" disagrees with the decision "${target.legacyId}"`,
			)
		}
		if (entry.targetCollection !== target.targetCollection) {
			errors.push(
				`translations "${entry.key}": targetCollection "${entry.targetCollection}" disagrees with the decision "${target.targetCollection}"`,
			)
		}
		// the source is looked up by the decision, not the entry, so a wrong sourceLegacyId cannot
		// dodge the freshness check
		const source = articleByLegacyId.get(target.legacyId)
		if (!source) {
			errors.push(
				`translations "${entry.key}": source article "${target.legacyId}" is absent from the corpus`,
			)
		} else if (sanitizedSourceDigest(source, site.referenceLocale) !== entry.sourceDigest) {
			stale.push(
				`translations "${entry.key}": sourceDigest is stale (source "${target.legacyId}" has changed); re-translate and refresh the digest`,
			)
		}
		// the schema only requires some provenance; here it must be an owner source
		if (
			entry.review.status === 'approved' &&
			(!entry.review.provenance ||
				!TRANSLATION_OWNER_PROVENANCE_SOURCES.has(entry.review.provenance.source))
		) {
			errors.push(
				`translations "${entry.key}": approved requires owner provenance (source ∈ ${[...TRANSLATION_OWNER_PROVENANCE_SOURCES].join(', ')}), got "${entry.review.provenance?.source ?? 'none'}"`,
			)
		}
	}
	for (const key of expected.keys()) {
		if (!seen.has(key)) errors.push(`translations: missing translation for key "${key}"`)
	}

	// translated + excluded + not-needed must account for every article source, so an untranslated
	// source cannot fall between the decisions and this contract
	const countOf = (action: string): number =>
		decisions.articles.filter((article) => article.translationAction === action).length
	const excluded = countOf('exclude')
	const notNeeded = countOf('not-needed')
	errors.push(...notNeededErrors(decisions, corpus, site))
	const translated = expected.size
	const total = translated + excluded + notNeeded
	if (total !== decisions.articles.length) {
		errors.push(
			`translation reconciliation: translated(${translated}) + excluded(${excluded}) + not-needed(${notNeeded}) = ${total} ≠ ${decisions.articles.length} article sources`,
		)
	}

	const approved = input.translations.filter((entry) => entry.review.status === 'approved').length

	return {
		errors,
		stale,
		counts: { translated, excluded, notNeeded, total, approved },
	}
}
