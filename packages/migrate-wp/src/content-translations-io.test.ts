import { describe, expect, it } from 'vitest'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'

import { refreshDigestScalar } from './content-translations-io.ts'
import { parseTranslations } from './translations.ts'

const SITE = { locales: ['en', 'ru'], referenceLocale: 'ru' } as const

const HEX_A = 'a'.repeat(64)
const HEX_B = 'b'.repeat(64)
const HEX_C = 'c'.repeat(64)

function makeEntry(key: string, digest: string) {
	return {
		key,
		sourceLegacyId: `wp:article:${key}`,
		targetCollection: 'articles' as const,
		sourceLocale: 'ru' as const,
		targetLocale: 'en' as const,
		sourceDigest: digest,
		review: {
			status: 'approved' as const,
			reviewedByOwner: true,
			provenance: { source: 'owner-review', note: 'x' },
		},
		en: { title: 'Title', body: 'Body' },
	}
}

// the leading comment proves the edit keeps comments intact
const contractYaml = (entries: ReturnType<typeof makeEntry>[]): string =>
	`# the translation contract\n${stringifyYaml({ version: 1, translations: entries })}`

describe('refreshDigestScalar', () => {
	it('changes only the sourceDigest of the target entry', () => {
		const yamlText = contractYaml([
			makeEntry('field-notes', HEX_A),
			makeEntry('first-snow', HEX_C),
		])
		const { yaml, previous } = refreshDigestScalar(yamlText, 'field-notes', HEX_B, SITE)
		expect(previous).toBe(HEX_A)
		const parsed = parseTranslations(parseYaml(yaml), SITE)
		const target = parsed.translations.find((entry) => entry.key === 'field-notes')!
		const other = parsed.translations.find((entry) => entry.key === 'first-snow')!
		expect(target.sourceDigest).toBe(HEX_B)
		expect(other.sourceDigest).toBe(HEX_C)
		expect(target.text).toEqual({ title: 'Title', body: 'Body' })
		expect(target.review.provenance).toEqual({ source: 'owner-review', note: 'x' })
	})

	it('keeps every other line byte for byte', () => {
		const yamlText = contractYaml([
			makeEntry('field-notes', HEX_A),
			makeEntry('first-snow', HEX_C),
		])
		const { yaml } = refreshDigestScalar(yamlText, 'field-notes', HEX_B, SITE)
		const before = yamlText.split('\n')
		const after = yaml.split('\n')
		expect(after).toHaveLength(before.length)
		const changed = before.map((line, i) => [line, after[i]]).filter(([a, b]) => a !== b)
		expect(changed).toHaveLength(1)
		expect(changed[0]![0]).toContain(HEX_A)
		expect(changed[0]![1]).toContain(HEX_B)
		expect(yaml).toContain('# the translation contract')
	})

	it('throws on a missing key', () => {
		const yamlText = contractYaml([makeEntry('field-notes', HEX_A)])
		expect(() => refreshDigestScalar(yamlText, 'ghost', HEX_B, SITE)).toThrow(/not found/)
	})

	it('throws on a duplicated key', () => {
		const yamlText = contractYaml([makeEntry('dup', HEX_A), makeEntry('dup', HEX_A)])
		expect(() => refreshDigestScalar(yamlText, 'dup', HEX_B, SITE)).toThrow(/duplicated/)
	})
})
