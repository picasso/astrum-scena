import type { Locale } from '@picasso-ai/astrum-scena/migration'

// the languages of a source field by the site's locales. A language adapter turns the raw value of a
// WordPress field into a text per locale: `missing` names the non-reference locales whose own text is
// absent and was filled with the reference text, so a gap is never lost. The value lists the reference
// locale first, so the first non-empty text is the reference one where it exists

export type LocalizedValue = Record<Locale, string>

export type ParseResult = {
	value: LocalizedValue
	missing: Locale[]
	// languages of the source that are no locale of the site, dropped from every value; present only
	// when a field has such text
	otherLanguages?: string[]
}

export type ParseFieldResult = ParseResult & {
	blocks?: ParseResult[]
}

export type LanguageAdapter = {
	// one value of a term or a meta field
	parse: (raw: string) => ParseResult
	// a post field, which may hold several Gutenberg blocks
	parseField: (raw: string) => ParseFieldResult
	// whether a raw value holds text of the reference language that the source did not mark with a
	// language, which an editor must check
	isAmbiguous: (raw: string) => boolean
}

export type SiteLanguages = {
	locales: readonly Locale[]
	referenceLocale: Locale
}

// the site's locales with the reference one first
export const referenceFirst = ({ locales, referenceLocale }: SiteLanguages): Locale[] => [
	referenceLocale,
	...locales.filter((locale) => locale !== referenceLocale),
]

export const translatedLocales = ({ locales, referenceLocale }: SiteLanguages): Locale[] =>
	locales.filter((locale) => locale !== referenceLocale)

export const firstText = (value: LocalizedValue): string =>
	Object.values(value).find((text) => text !== '') ?? ''

// the scripts of the languages whose script tells untranslated text apart from a translation into a
// language of another script; this is common knowledge of languages, not of a site. Russian counts its
// modern alphabet only (yo included), so Old Church Slavonic or Ukrainian letters never count as Russian.
// A language of the Latin script has no entry: a Latin text in a Latin-script translation proves
// nothing, so such a language is checked only against the reference text itself
type LanguageScript = { script: string; letters?: string }

const SCRIPT_BY_LANGUAGE: Readonly<Record<string, LanguageScript>> = {
	ru: { script: 'Cyrillic', letters: '[А-Яа-яЁё]' },
	uk: { script: 'Cyrillic' },
	be: { script: 'Cyrillic' },
	bg: { script: 'Cyrillic' },
	sr: { script: 'Cyrillic' },
	mk: { script: 'Cyrillic' },
	kk: { script: 'Cyrillic' },
	el: { script: 'Greek' },
	he: { script: 'Hebrew' },
	ar: { script: 'Arabic' },
	fa: { script: 'Arabic' },
	hy: { script: 'Armenian' },
	ka: { script: 'Georgian' },
	hi: { script: 'Devanagari' },
	th: { script: 'Thai' },
	zh: { script: 'Han' },
	ja: { script: 'Han', letters: '[\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Han}]' },
	ko: { script: 'Hangul' },
}

const scriptOf = (locale: Locale): LanguageScript | undefined =>
	SCRIPT_BY_LANGUAGE[locale.toLowerCase().split(/[-_]/)[0] ?? locale]

const scriptPattern = (script: string): string => `\\p{Script=${script}}`

// the letters that mark text of `target` as untranslated reference text: those of the reference
// language when it has an entry and `target` is written in another script
export function untranslatedLetters(reference: Locale, target: Locale): RegExp | undefined {
	const language = scriptOf(reference)
	if (language === undefined || language.script === scriptOf(target)?.script) return undefined
	return new RegExp(language.letters ?? scriptPattern(language.script), 'u')
}

// fail-closed: a single letter of the reference language marks the text as untranslated; a language
// without a script entry is untranslated when it repeats the reference text
export function isUntranslated(
	value: string,
	referenceValue: string,
	reference: Locale,
	target: Locale,
): boolean {
	const letters = untranslatedLetters(reference, target)
	if (letters !== undefined) return letters.test(value)
	return value.trim() !== '' && value.trim() === referenceValue.trim()
}

// the importer's soft review heuristic works on ratios, so it needs a count
export function countLetters(value: string, letters: RegExp): number {
	return value.match(new RegExp(letters.source, 'gu'))?.length ?? 0
}

// whether a value carries letters of the reference language's script, for the neutral-text check of a
// multilingual source; a reference language without a script entry cannot be told apart
export function hasReferenceScript(value: string, reference: Locale): boolean {
	const language = scriptOf(reference)
	return language !== undefined && new RegExp(scriptPattern(language.script), 'u').test(value)
}
