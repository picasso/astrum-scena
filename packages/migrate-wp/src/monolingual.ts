import type { LanguageAdapter, ParseResult, SiteLanguages } from './language.ts'
import { DATA_FILE } from './paths.ts'
import { hasQTranslateMarkup } from './qtranslate.ts'

// the language adapter of a WordPress site written in one language: every field is the text of the
// site's only locale. qTranslate markup in such a source means the adapter was chosen wrongly, so it
// fails instead of publishing the markup as text

export function monolingualAdapter(site: SiteLanguages): LanguageAdapter {
	const [locale, ...rest] = site.locales
	if (locale === undefined || rest.length > 0)
		throw new Error(
			`the monolingual language adapter needs a site of one locale, got [${site.locales.join(', ')}]`,
		)
	const parse = (raw: string): ParseResult => {
		const text = (raw ?? '').trim()
		if (hasQTranslateMarkup(text))
			throw new Error(
				`qTranslate markup in a monolingual source: set language.adapter to qtranslate in ${DATA_FILE.source} (${JSON.stringify(text.slice(0, 60))})`,
			)
		return { value: { [locale]: text }, missing: [] }
	}
	return { parse, parseField: parse, isAmbiguous: () => false }
}
