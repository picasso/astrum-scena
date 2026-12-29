import type { ContentDecisions } from './decisions.ts'
import { omittedLocales, restoresByDocument } from './full-mapping.ts'
import { legacyDocumentBody, restoreAnchorError } from './importer.ts'
import { type SiteLanguages, translatedLocales } from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import type { Translations } from './translations.ts'

// whether a restore anchors a locale whose text may come from an approved translation, so the check
// needs the translation contract
export const anchorsTranslations = (contract: ContentDecisions, site: SiteLanguages): boolean =>
	contract.documentMedia.some((media) =>
		media.restores.some((restore) =>
			translatedLocales(site).some((locale) => restore.placement?.[locale] !== undefined),
		),
	)

// every restored photo whose anchor the body the import will write lacks, in every document and
// locale at once; an omitted body has no place for a photo yet, so its anchor waits
export function restoreAnchorErrors(
	contract: ContentDecisions,
	corpus: NormalizedCorpus,
	translations: Translations,
	site: SiteLanguages,
	skipped: ReadonlySet<string>,
): string[] {
	const sources = new Map(
		[...corpus.articles, ...corpus.pages].map((source) => [source.legacyId, source]),
	)
	const restores = restoresByDocument(contract)
	return [...contract.articles, ...contract.pages].flatMap((decision) => {
		const own = restores.get(decision.legacyId)
		const source = sources.get(decision.legacyId)
		if (!own || !source || decision.action === 'exclude' || skipped.has(decision.legacyId))
			return []
		const approved = new Map(
			translations.translations
				.filter(
					(entry) =>
						entry.review.status === 'approved' &&
						entry.sourceLegacyId === decision.legacyId,
				)
				.map((entry) => [entry.targetLocale, entry.text.body]),
		)
		const omitted = omittedLocales(decision, source, site)
		return site.locales.flatMap((locale) => {
			const translated = approved.get(locale)
			if (translated === undefined && omitted.includes(locale)) return []
			const body = translated ?? legacyDocumentBody(source, locale).markdown
			return own.flatMap(
				(restore) => restoreAnchorError(body, restore, locale, decision.legacyId) ?? [],
			)
		})
	})
}
