import { readFile, rename, writeFile } from 'node:fs/promises'

import { format, resolveConfig } from 'prettier'
import { isScalar, parse as parseYaml, parseDocument } from 'yaml'

import { type ContentDecisions, parseContentDecisions } from './decisions.ts'
import type { SiteLanguages } from './language.ts'
import { loadNormalizedCorpus, type NormalizedCorpus } from './legacy-corpus.ts'
import { dataFile, type MigrationPaths, reportFile } from './paths.ts'
import { serializeTranslationReview } from './translation-review.ts'
import { parseTranslations, sanitizedSourceDigest, type Translations } from './translations.ts'
import { EMPTY_TRANSLATIONS, readOptionalYaml } from './yaml-data.ts'

// the inputs the translation contract is checked and reviewed against, read from the migration data.
// The review is rendered through the site's prettier config, so the generated file passes its format
// check and drift compares byte for byte

export type TranslationReviewInputs = {
	translations: Translations
	decisions: ContentDecisions
	corpus: NormalizedCorpus
	site: SiteLanguages
}

export async function loadTranslationReviewInputs(
	paths: MigrationPaths,
	site: SiteLanguages,
): Promise<TranslationReviewInputs> {
	const [translationsRaw, decisionsRaw, corpus] = await Promise.all([
		readOptionalYaml(dataFile(paths, 'translations'), EMPTY_TRANSLATIONS),
		readFile(dataFile(paths, 'decisions'), 'utf8'),
		loadNormalizedCorpus(paths.normalized, site),
	])
	return {
		translations: parseTranslations(translationsRaw, site),
		decisions: parseContentDecisions(parseYaml(decisionsRaw), site.locales),
		corpus,
		site,
	}
}

export async function renderTranslationReview(
	paths: MigrationPaths,
	inputs: TranslationReviewInputs,
): Promise<string> {
	const markdown = serializeTranslationReview(
		inputs.translations,
		inputs.decisions,
		inputs.corpus,
		inputs.site,
	)
	const reviewPath = reportFile(paths, 'translationReview')
	const prettierConfig = await resolveConfig(reviewPath)
	return format(markdown, { ...prettierConfig, filepath: reviewPath })
}

// edits the YAML text rather than re-serializing it, so comments and layout survive; a missing or
// duplicated key throws so the wrong entry is never refreshed. The caller formats with prettier
export function refreshDigestScalar(
	yamlText: string,
	key: string,
	nextDigest: string,
	site: SiteLanguages,
): { yaml: string; previous: string } {
	const document = parseDocument(yamlText, { keepSourceTokens: true })
	const parsed = parseTranslations(document.toJS(), site)
	const indices = parsed.translations
		.map((entry, index) => (entry.key === key ? index : -1))
		.filter((index) => index >= 0)
	if (indices.length === 0) throw new Error(`translation key "${key}" not found in the contract`)
	if (indices.length > 1)
		throw new Error(`translation key "${key}" is duplicated in the contract`)
	const index = indices[0]!
	const previous = parsed.translations[index]!.sourceDigest
	const scalar = document.getIn(['translations', index, 'sourceDigest'], true)
	if (!isScalar(scalar)) throw new Error(`sourceDigest for "${key}" is not a scalar`)
	scalar.value = nextDigest
	return { yaml: document.toString({ lineWidth: 0 }), previous }
}

// the owner-authorized digest sync of ADR-0011: it rewrites only the entry's `sourceDigest` to that of
// the current reference source, never its text, review or provenance. Run it only once the translation
// already matches the corrected reference text, otherwise an outdated translation passes the
// freshness check
export async function refreshTranslationDigest(
	paths: MigrationPaths,
	key: string,
	site: SiteLanguages,
): Promise<{ isApproved: boolean; previous: string; next: string }> {
	const translationPath = dataFile(paths, 'translations')
	const [raw, corpus] = await Promise.all([
		readFile(translationPath, 'utf8'),
		loadNormalizedCorpus(paths.normalized, site),
	])
	const entry = parseTranslations(parseYaml(raw), site).translations.find(
		(item) => item.key === key,
	)
	if (!entry) throw new Error(`translation key "${key}" not found in the contract`)
	const source = corpus.articles.find((article) => article.legacyId === entry.sourceLegacyId)
	if (!source)
		throw new Error(`source "${entry.sourceLegacyId}" for "${key}" is absent from the corpus`)

	const next = sanitizedSourceDigest(source, site.referenceLocale)
	const { yaml: edited, previous } = refreshDigestScalar(raw, key, next, site)
	const isApproved = entry.review.status === 'approved'
	if (previous === next) return { isApproved, previous, next }

	const prettierConfig = await resolveConfig(translationPath)
	const output = await format(edited, { ...prettierConfig, filepath: translationPath })
	const temporaryPath = `${translationPath}.tmp`
	await writeFile(temporaryPath, output, 'utf8')
	await rename(temporaryPath, translationPath)
	return { isApproved, previous, next }
}
