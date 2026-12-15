import { describe, expect, it } from 'vitest'

import { type ErrataEntry, errataIssues, parseErrata } from './errata.ts'

function makeEntry(overrides: Partial<ErrataEntry> = {}): ErrataEntry {
	return {
		date: '2026-08-24',
		docLegacyId: 'wp:article:1020',
		locale: 'ru',
		field: 'content',
		kind: 'typo',
		summary: 'fixed a misspelled word in the intro',
		...overrides,
	}
}

const log = (...corrections: unknown[]) => ({ version: 1, corrections })

describe('parseErrata', () => {
	it('accepts an empty log', () => {
		expect(parseErrata(log())).toEqual({ version: 1, corrections: [] })
	})

	it('accepts a well-formed correction with an optional note', () => {
		const errata = parseErrata(
			log(makeEntry({ kind: 'factcheck', note: 'renamed vendor per fact-check' })),
		)
		expect(errata.corrections).toHaveLength(1)
		expect(errata.corrections[0]?.note).toBe('renamed vendor per fact-check')
	})

	it('accepts every edit kind and every localized field', () => {
		for (const kind of ['typo', 'factcheck', 'linkfix', 'deadnote', 'deletion'] as const)
			expect(() => parseErrata(log(makeEntry({ kind })))).not.toThrow()
		for (const field of ['title', 'excerpt', 'caption', 'description', 'alt', 'name'] as const)
			expect(() => parseErrata(log(makeEntry({ field })))).not.toThrow()
	})

	it.each([
		['an unknown kind', { kind: 'rewrite' }],
		['a non-ru locale, since EN is derived', { locale: 'en' }],
		['a malformed date', { date: '24-08-2026' }],
		['an impossible calendar date', { date: '2026-13-45' }],
		['a summary with a pipe', { summary: 'a | b' }],
		['a summary with a newline', { summary: 'a\nb' }],
		['a whitespace-only summary', { summary: '   ' }],
		['an unknown field', { field: 'slug' }],
		['an empty legacy id', { docLegacyId: ' ' }],
	])('rejects %s', (_, overrides) => {
		expect(() => parseErrata(log(makeEntry(overrides as Partial<ErrataEntry>)))).toThrow()
	})

	it('rejects an unknown top-level key', () => {
		expect(() => parseErrata({ ...log(), extra: true })).toThrow()
	})
})

describe('errataIssues', () => {
	it('is empty for a valid log', () => {
		expect(errataIssues(log(makeEntry()))).toEqual([])
	})

	it('lists every problem with its path', () => {
		const issues = errataIssues(
			log(makeEntry(), makeEntry({ kind: 'rewrite' as never, date: '2026-02-30' })),
		)
		expect(issues).toHaveLength(2)
		expect(issues.some((issue) => issue.startsWith('corrections.1.kind:'))).toBe(true)
		expect(issues.some((issue) => issue.startsWith('corrections.1.date:'))).toBe(true)
	})

	it('names the root of a log that is not an object', () => {
		expect(errataIssues(null)[0]).toMatch(/^\(root\): /)
	})
})
