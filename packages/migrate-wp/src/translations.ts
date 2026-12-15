import { createHash } from 'node:crypto'

import {
	extractLegacyLinks,
	kebabIdSchema,
	SHA256_HEX_PATTERN,
} from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

import type { ContentDecisions } from './decisions.ts'
import { serializeLegacyMarkdown } from './importer.ts'
import { containsRussian } from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import type { LegacyContent } from './wordpress/normalize.ts'

// owner-approved EN title/excerpt/body for article sources whose legacy EN is unreliable (byte-equal
// to RU or Cyrillic). A full re-import applies an entry only once the owner approved it and its
// source digest is still fresh, so an unconfirmed or outdated translation never materializes
//
// invariants (schema plus `reconcileTranslations`): the keys cover the decision translate-set
// exactly; `translated + excluded + not-needed` equals the number of article sources;
// sourceLegacyId and targetCollection agree with the decision; the digest matches the current
// sanitized RU; an approved entry carries owner provenance and non-empty EN. A draft may be empty
//
// `reviewedByOwner` is never set by a model: only the owner approves, by editing the data file

// `import-translations.yaml` of the migration data is an import-only EN overlay: only the importer and
// the migration tooling read it, never the site's build. The authoritative working-mode EN is
// `src/content/*.en.md(x)`; this file is the migration EN source a re-import injects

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

const localizedEnglishSchema = z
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

// `key` is the target document's translationKey (its canonical id)
const translationEntrySchema = z
	.object({
		key: kebabIdSchema,
		sourceLegacyId: z.string().min(1),
		targetCollection: z.enum(['articles', 'courses']),
		sourceLocale: z.literal('ru'),
		targetLocale: z.literal('en'),
		// sha256 of the source's sanitized RU body; a RU edit makes the entry stale in reconcile
		sourceDigest: z
			.string()
			.regex(SHA256_HEX_PATTERN, 'sourceDigest must be a sha256 hex digest'),
		review: translationReviewSchema,
		en: localizedEnglishSchema,
	})
	.strict()
	.superRefine((value, context) => {
		const approved = value.review.status === 'approved'
		// status and `reviewedByOwner` are one axis: a flagged draft would let the importer apply
		// unconfirmed EN
		if (approved !== value.review.reviewedByOwner) {
			context.addIssue({
				code: 'custom',
				message: 'review.reviewedByOwner must be true exactly when status is approved',
				path: ['review', 'reviewedByOwner'],
			})
		}
		if (approved) {
			if (!value.review.provenance) {
				context.addIssue({
					code: 'custom',
					message: 'approved translation requires owner provenance',
					path: ['review', 'provenance'],
				})
			}
			if (!value.en.title.trim()) {
				context.addIssue({
					code: 'custom',
					message: 'approved translation requires a non-empty English title',
					path: ['en', 'title'],
				})
			}
			if (!value.en.body.trim()) {
				context.addIssue({
					code: 'custom',
					message: 'approved translation requires a non-empty English body',
					path: ['en', 'body'],
				})
			}
		}
	})

export const translationsSchema = z
	.object({
		version: z.literal(1),
		translations: z.array(translationEntrySchema),
	})
	.strict()

export type TranslationEntry = z.infer<typeof translationEntrySchema>
export type Translations = z.infer<typeof translationsSchema>

export function parseTranslations(value: unknown): Translations {
	return translationsSchema.parse(value)
}

// hashes the RU body exactly as the importer materializes it, so it is the freshness anchor: any RU
// body edit makes every translation of that source stale
export function sanitizedSourceDigest(source: LegacyContent): string {
	const ru = serializeLegacyMarkdown(source.content.value.ru, { title: source.title.value.ru })
	return createHash('sha256').update(ru, 'utf8').digest('hex')
}

// --- Verification -----------------------------------------------------------
//
// editorial checks of one entry's EN against the sanitized RU body. A `blocking` issue makes the EN
// unpublishable (the importer fails closed on an approved entry); `advisory` issues only reach the
// review packet, because they are heuristics where an automatic failure would misfire

export type TranslationIssueField = 'title' | 'excerpt' | 'body'
export type TranslationIssueSeverity = 'blocking' | 'advisory'

export type TranslationIssue = {
	field: TranslationIssueField
	code: string
	severity: TranslationIssueSeverity
	detail: string
}

// only Latin markers: Cyrillic placeholders already fail the Cyrillic check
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
	sanitizedRuBody: string,
): TranslationIssue[] {
	const issues: TranslationIssue[] = []
	const fields: { field: TranslationIssueField; value: string; required: boolean }[] = [
		{ field: 'title', value: entry.en.title, required: true },
		{ field: 'excerpt', value: entry.en.excerpt ?? '', required: false },
		{ field: 'body', value: entry.en.body, required: true },
	]

	for (const { field, value, required } of fields) {
		const trimmed = value.trim()
		if (!trimmed) {
			if (required) {
				issues.push({
					field,
					code: 'empty',
					severity: 'blocking',
					detail: `English ${field} is empty`,
				})
			}
			continue
		}
		if (containsRussian(value)) {
			issues.push({
				field,
				code: 'cyrillic',
				severity: 'blocking',
				detail: `English ${field} contains Cyrillic characters`,
			})
		}
		if (PLACEHOLDER_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'placeholder',
				severity: 'blocking',
				detail: `English ${field} contains a placeholder marker`,
			})
		}
		if (LEGACY_LINK_PLACEHOLDER_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'legacy-link-placeholder',
				severity: 'blocking',
				detail: `English ${field} contains a legacy removed-link marker`,
			})
		}
		if (KNOWN_SHORTCODE_PATTERN.test(value) || ATTR_SHORTCODE_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'legacy-shortcode',
				severity: 'blocking',
				detail: `English ${field} contains a legacy shortcode`,
			})
		}
		if (HTML_TAG_PATTERN.test(value)) {
			issues.push({
				field,
				code: 'raw-html',
				severity: 'blocking',
				detail: `English ${field} contains raw HTML or script markup`,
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
						detail: `English ${field} has an unsafe or malformed link target "${url}"`,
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
				detail: `English ${field} contains a dangerous URL scheme (javascript:/vbscript:/data:)`,
			})
		}
	}

	// a body equal to the RU source is copied Russian, not a translation
	if (entry.en.body.trim() && entry.en.body.trim() === sanitizedRuBody.trim()) {
		issues.push({
			field: 'body',
			code: 'insufficient-difference',
			severity: 'blocking',
			detail: 'English body is identical to the Russian source',
		})
	}

	const ruLinks = extractLegacyLinks(sanitizedRuBody).occurrences
	const enLinks = extractLegacyLinks(entry.en.body).occurrences
	if (ruLinks.length !== enLinks.length) {
		issues.push({
			field: 'body',
			code: 'link-count',
			severity: 'blocking',
			detail: `English body has ${enLinks.length} links; Russian source has ${ruLinks.length}`,
		})
	} else {
		const mismatches = ruLinks
			.map((link, index) => ({
				ordinal: index + 1,
				ru: link.rawHref,
				en: enLinks[index]?.rawHref ?? '',
			}))
			.filter((link) => link.ru !== link.en)
		if (mismatches.length > 0) {
			issues.push({
				field: 'body',
				code: 'link-target-parity',
				severity: 'blocking',
				detail: `English link destinations differ from the Russian source: ${mismatches
					.map((link) => `#${link.ordinal} "${link.ru}" → "${link.en}"`)
					.join(', ')}`,
			})
		}
	}

	// advisory only: reformatting such as "24-70mm" or "f/2.8" makes number parity misfire
	if (entry.en.body.trim()) {
		const ruNumbers = multisetOf(sanitizedRuBody.match(NUMBER_PATTERN) ?? [])
		const enNumbers = multisetOf(entry.en.body.match(NUMBER_PATTERN) ?? [])
		const missing = [...ruNumbers.entries()]
			.filter(([token, count]) => (enNumbers.get(token) ?? 0) < count)
			.map(([token]) => token)
		if (missing.length > 0) {
			issues.push({
				field: 'body',
				code: 'number-parity',
				severity: 'advisory',
				detail: `Numbers present in the Russian source are missing in English: ${missing.join(', ')}`,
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

export type TranslationReport = {
	errors: string[]
	counts: TranslationCounts
}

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

export function reconcileTranslations(
	input: Translations,
	decisions: ContentDecisions,
	corpus: NormalizedCorpus,
): TranslationReport {
	const errors: string[] = []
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
		} else if (sanitizedSourceDigest(source) !== entry.sourceDigest) {
			errors.push(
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
	let excluded = 0
	let notNeeded = 0
	for (const article of decisions.articles) {
		if (article.translationAction === 'exclude') {
			excluded += 1
		} else if (article.translationAction === 'not-needed') {
			notNeeded += 1
			// `not-needed` is not taken on trust: legacy EN often had only a translated title over a copy
			// of the RU body. `enMissing` cannot tell, because qTranslate put a
			// RU copy into the EN slot, so the body itself must be non-empty, Latin and differ from RU
			const source = article.canonical ? articleByLegacyId.get(article.legacyId) : undefined
			if (!source) {
				errors.push(
					`translations: not-needed article "${article.legacyId}" is absent from the corpus; cannot verify its English body`,
				)
			} else {
				const enBody = serializeLegacyMarkdown(source.content.value.en, {
					title: source.title.value.en,
				})
				const ruBody = serializeLegacyMarkdown(source.content.value.ru, {
					title: source.title.value.ru,
				})
				if (!enBody.trim() || containsRussian(enBody) || enBody === ruBody) {
					errors.push(
						`translations: not-needed article "${article.legacyId}" has no genuine standalone English body (empty, Cyrillic, or byte-equal to Russian); reclassify translationAction to translate`,
					)
				}
			}
		}
	}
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
		counts: { translated, excluded, notNeeded, total, approved },
	}
}
