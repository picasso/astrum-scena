// untranslated Russian means letters of the modern Russian alphabet (incl. yo); Old Church
// Slavonic, extended Cyrillic ranges and neighbouring languages never occur in the legacy content, so they
// are deliberately left out to keep the check simple
const RUSSIAN_LETTER_CLASS = '[А-Яа-яЁё]'
const russianLetter = new RegExp(RUSSIAN_LETTER_CLASS)
const russianLetters = new RegExp(RUSSIAN_LETTER_CLASS, 'g')

// fail-closed: a single Russian letter marks EN text as untranslated
export function containsRussian(value: string): boolean {
	return russianLetter.test(value)
}

// the migration importer's soft review heuristic works on ratios, so it needs a count
export function countRussianLetters(value: string): number {
	return value.match(russianLetters)?.length ?? 0
}
