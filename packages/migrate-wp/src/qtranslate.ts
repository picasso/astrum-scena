import type { Locale } from '@picasso-ai/astrum-scena/migration'

import {
	hasReferenceScript,
	type LanguageAdapter,
	type LocalizedValue,
	type ParseFieldResult,
	type ParseResult,
	referenceFirst,
	type SiteLanguages,
} from './language.ts'

// the language adapter of a qTranslate source: markup `[:ru]…[:en]…[:]` is parsed by tags, not
// position, since the order of the languages varies. A qTranslate language code is a locale of the
// site when it equals it; text of any other code is dropped and its language named

// the legacy data's "empty" sentinel
const EMPTY_SENTINEL = '-'

// text outside language blocks belongs to every language in qTranslate, so it must land in every
// locale by position instead of being lost
const MARKER_RE =
	/<!--:(?<commentLang>[a-z]{2,3})-->|<!--:-->|(?:\[:(?<squareLang>[a-z]{2,3})\]|\[:\])|(?:{:(?<braceLang>[a-z]{2,3})}|{:})/g

const LANGUAGE_MARKER_RE = /<!--:[a-z]{2,3}-->|\[:[a-z]{2,3}\]|{:[a-z]{2,3}}/

const BLOCK_SEPARATOR = '[,]'

// a block of empty markup such as `<p></p>` or `&nbsp;` holds no translation
const hasText = (text: string): boolean =>
	text
		.replace(/<[^>]*>/g, '')
		.replaceAll('&nbsp;', ' ')
		.trim() !== ''

export const hasQTranslateMarkup = (raw: string): boolean => LANGUAGE_MARKER_RE.test(raw)

const sameEverywhere = (locales: readonly Locale[], text: string): LocalizedValue =>
	Object.fromEntries(locales.map((locale) => [locale, text]))

export function parseQTranslate(raw: string, site: SiteLanguages): ParseResult {
	const locales = referenceFirst(site)
	const s = (raw ?? '').trim()

	if (s === EMPTY_SENTINEL) return { value: sameEverywhere(locales, ''), missing: [] }

	// no markers means the same text for every language in qTranslate
	if (!/<!--:|\[:|{:/.test(s)) return { value: sameEverywhere(locales, s), missing: [] }

	// line breaks inside are kept for multi-paragraph bodies; only the ends are trimmed
	const text = new Map<Locale, string>(locales.map((locale) => [locale, '']))
	// a language counts as present only when its block has text: `[:en][:]` is a missing translation
	const present = new Set<Locale>()
	let hasLanguageMarker = false
	const otherLanguages: string[] = []
	let target: Locale | 'neutral' | 'other' = 'neutral'
	let lastIndex = 0

	MARKER_RE.lastIndex = 0
	let match: RegExpExecArray | null
	const emit = (chunk: string) => {
		if (chunk === '' || target === 'other') return
		if (target === 'neutral') {
			for (const locale of locales) text.set(locale, `${text.get(locale)}${chunk}`)
			return
		}
		text.set(target, `${text.get(target)}${chunk}`)
		if (hasText(chunk)) present.add(target)
	}
	while ((match = MARKER_RE.exec(s)) !== null) {
		emit(s.slice(lastIndex, match.index))
		const lang =
			match.groups?.commentLang ?? match.groups?.squareLang ?? match.groups?.braceLang
		if (lang === undefined) {
			target = 'neutral'
		} else {
			hasLanguageMarker = true
			if (text.has(lang)) {
				target = lang
			} else {
				target = 'other'
				if (!otherLanguages.includes(lang)) otherLanguages.push(lang)
			}
		}
		lastIndex = MARKER_RE.lastIndex
	}
	emit(s.slice(lastIndex))

	const other = otherLanguages.length > 0 ? { otherLanguages } : {}
	const trimmed = new Map(locales.map((locale) => [locale, (text.get(locale) ?? '').trim()]))

	// an absent locale takes the reference text, or the first present one when the reference itself
	// is absent; only an absent non-reference locale is a missing translation
	const source = locales.find((locale) => present.has(locale))
	if (source !== undefined) {
		const fallback = present.has(site.referenceLocale) ? site.referenceLocale : source
		const missing = locales.filter(
			(locale) => !present.has(locale) && locale !== site.referenceLocale,
		)
		const value = Object.fromEntries(
			locales.map((locale) => [
				locale,
				present.has(locale) ? trimmed.get(locale)! : trimmed.get(fallback)!,
			]),
		)
		return { value, missing, ...other }
	}
	// empty or foreign blocks leave the neutral text, which every language shares
	if (hasLanguageMarker) {
		return { value: Object.fromEntries(trimmed), missing: [], ...other }
	}

	// markers without a language block mean the same text for every language
	return { value: sameEverywhere(locales, s), missing: [] }
}

export function parseQTranslateBlocks(raw: string, site: SiteLanguages): ParseResult[] {
	return raw.split(BLOCK_SEPARATOR).map((block) => parseQTranslate(block, site))
}

export function parseQTranslateField(raw: string, site: SiteLanguages): ParseFieldResult {
	const blocks = parseQTranslateBlocks(raw, site)
	if (blocks.length === 1) return blocks[0] ?? parseQTranslate(raw, site)
	const otherLanguages = [...new Set(blocks.flatMap((block) => block.otherLanguages ?? []))]
	const locales = referenceFirst(site)
	return {
		blocks,
		missing: locales.filter((locale) => blocks.some((block) => block.missing.includes(locale))),
		...(otherLanguages.length > 0 ? { otherLanguages } : {}),
		value: Object.fromEntries(
			locales.map((locale) => [
				locale,
				blocks.map((block) => block.value[locale]).join(BLOCK_SEPARATOR),
			]),
		),
	}
}

export const qtranslateAdapter = (site: SiteLanguages): LanguageAdapter => ({
	parse: (raw) => parseQTranslate(raw, site),
	parseField: (raw) => parseQTranslateField(raw, site),
	isAmbiguous: (raw) =>
		hasReferenceScript(raw, site.referenceLocale) && !hasQTranslateMarkup(raw),
})
