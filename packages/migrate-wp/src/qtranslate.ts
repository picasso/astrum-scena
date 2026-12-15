// qTranslate markup `[:ru]…[:en]…[:]` is parsed by tags, not position: the locale order varies

export type Localized = {
	ru: string
	en: string
}

export type ParseResult = {
	value: Localized
	// the English block is missing or empty and filled with Russian
	enMissing: boolean
	// the languages of the blocks other than ru and en, dropped from both values; present only when
	// a field has such blocks
	otherLanguages?: string[]
}

export type ParseFieldResult = ParseResult & {
	blocks?: ParseResult[]
}

// the legacy data's "empty" sentinel
const EMPTY_SENTINEL = '-'

// text outside language blocks belongs to every language in qTranslate, so it must land in both
// locales by position instead of being lost
const MARKER_RE =
	/<!--:(?<commentLang>[a-z]{2,3})-->|<!--:-->|(?:\[:(?<squareLang>[a-z]{2,3})\]|\[:\])|(?:{:(?<braceLang>[a-z]{2,3})}|{:})/g

const BLOCK_SEPARATOR = '[,]'

// a block of empty markup such as `<p></p>` or `&nbsp;` holds no translation
const hasText = (text: string): boolean =>
	text
		.replace(/<[^>]*>/g, '')
		.replaceAll('&nbsp;', ' ')
		.trim() !== ''

export function parseQTranslate(raw: string): ParseResult {
	const s = (raw ?? '').trim()

	if (s === EMPTY_SENTINEL) {
		return { value: { ru: '', en: '' }, enMissing: false }
	}

	// no markers means the same text for every language in qTranslate
	if (!/<!--:|\[:|{:/.test(s)) {
		return { value: { ru: s, en: s }, enMissing: false }
	}

	// line breaks inside are kept for multi-paragraph bodies; only the ends are trimmed
	let ru = ''
	let en = ''
	// a language counts as present only when its block has text: `[:en][:]` is a missing translation
	let hasRu = false
	let hasEn = false
	let hasLanguageMarker = false
	const otherLanguages: string[] = []
	let target: 'neutral' | 'ru' | 'en' | 'other' = 'neutral'
	let lastIndex = 0

	MARKER_RE.lastIndex = 0
	let match: RegExpExecArray | null
	const emit = (text: string) => {
		if (text === '') return
		if (target === 'neutral') {
			ru += text
			en += text
		} else if (target === 'ru') {
			ru += text
			if (hasText(text)) hasRu = true
		} else if (target === 'en') {
			en += text
			if (hasText(text)) hasEn = true
		}
	}
	while ((match = MARKER_RE.exec(s)) !== null) {
		emit(s.slice(lastIndex, match.index))
		const lang =
			match.groups?.commentLang ?? match.groups?.squareLang ?? match.groups?.braceLang
		if (lang === undefined) {
			target = 'neutral'
		} else {
			hasLanguageMarker = true
			if (lang === 'ru' || lang === 'en') {
				target = lang
			} else {
				target = 'other'
				if (!otherLanguages.includes(lang)) otherLanguages.push(lang)
			}
		}
		lastIndex = MARKER_RE.lastIndex
	}
	emit(s.slice(lastIndex))

	ru = ru.trim()
	en = en.trim()
	const other = otherLanguages.length > 0 ? { otherLanguages } : {}

	if (hasRu && hasEn) {
		return { value: { ru, en }, enMissing: false, ...other }
	}
	if (hasRu) {
		return { value: { ru, en: ru }, enMissing: true, ...other }
	}
	if (hasEn) {
		return { value: { ru: en, en }, enMissing: false, ...other }
	}
	// empty or foreign blocks leave the neutral text, which both languages share
	if (hasLanguageMarker) {
		return { value: { ru, en }, enMissing: false, ...other }
	}

	// markers without a language block mean the same text for every language
	return { value: { ru: s, en: s }, enMissing: false }
}

export function parseQTranslateBlocks(raw: string): ParseResult[] {
	return raw.split(BLOCK_SEPARATOR).map(parseQTranslate)
}

export function parseQTranslateField(raw: string): ParseFieldResult {
	const blocks = parseQTranslateBlocks(raw)
	if (blocks.length === 1) return blocks[0] ?? parseQTranslate(raw)
	const otherLanguages = [...new Set(blocks.flatMap((block) => block.otherLanguages ?? []))]
	return {
		blocks,
		enMissing: blocks.some((block) => block.enMissing),
		...(otherLanguages.length > 0 ? { otherLanguages } : {}),
		value: {
			ru: blocks.map((block) => block.value.ru).join(BLOCK_SEPARATOR),
			en: blocks.map((block) => block.value.en).join(BLOCK_SEPARATOR),
		},
	}
}
