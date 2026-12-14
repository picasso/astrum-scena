// qTranslate markup `[:ru]…[:en]…[:]` is parsed by tags, not position: the locale order varies

export type Localized = {
	ru: string
	en: string
}

export type ParseResult = {
	value: Localized
	// the English block is missing and filled with Russian
	enMissing: boolean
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
	let hasRu = false
	let hasEn = false
	let target: 'neutral' | 'ru' | 'en' = 'neutral'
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
		} else {
			en += text
		}
	}
	while ((match = MARKER_RE.exec(s)) !== null) {
		emit(s.slice(lastIndex, match.index))
		const lang =
			match.groups?.commentLang ?? match.groups?.squareLang ?? match.groups?.braceLang
		if (match[0] === '[:]' || match[0] === '<!--:-->' || match[0] === '{:}') {
			target = 'neutral'
		} else if (lang === 'ru') {
			target = 'ru'
			hasRu = true
		} else if (lang === 'en') {
			target = 'en'
			hasEn = true
		} else {
			target = 'neutral'
		}
		lastIndex = MARKER_RE.lastIndex
	}
	emit(s.slice(lastIndex))

	ru = ru.trim()
	en = en.trim()

	if (hasRu && hasEn) {
		return { value: { ru, en }, enMissing: false }
	}
	if (hasRu) {
		return { value: { ru, en: ru }, enMissing: true }
	}
	if (hasEn) {
		return { value: { ru: en, en }, enMissing: false }
	}

	// markers without a recognised language block mean the same text for every language
	return { value: { ru: s, en: s }, enMissing: false }
}

export function parseQTranslateBlocks(raw: string): ParseResult[] {
	return raw.split(BLOCK_SEPARATOR).map(parseQTranslate)
}

export function parseQTranslateField(raw: string): ParseFieldResult {
	const blocks = parseQTranslateBlocks(raw)
	if (blocks.length === 1) return blocks[0] ?? parseQTranslate(raw)
	return {
		blocks,
		enMissing: blocks.some((block) => block.enMissing),
		value: {
			ru: blocks.map((block) => block.value.ru).join(BLOCK_SEPARATOR),
			en: blocks.map((block) => block.value.en).join(BLOCK_SEPARATOR),
		},
	}
}
