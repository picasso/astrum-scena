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
	it('changes the digest and the approval of the target entry alone', () => {
		const yamlText = contractYaml([
			makeEntry('field-notes', HEX_A),
			makeEntry('first-snow', HEX_C),
		])
		const { yaml, previous, wasApproved } = refreshDigestScalar(
			yamlText,
			'field-notes',
			HEX_B,
			SITE,
		)
		expect(previous).toBe(HEX_A)
		expect(wasApproved).toBe(true)
		const parsed = parseTranslations(parseYaml(yaml), SITE)
		const target = parsed.translations.find((entry) => entry.key === 'field-notes')!
		const other = parsed.translations.find((entry) => entry.key === 'first-snow')!
		expect(target.sourceDigest).toBe(HEX_B)
		expect(other.sourceDigest).toBe(HEX_C)
		expect(target.text).toEqual({ title: 'Title', body: 'Body' })
		expect(target.review).toEqual({
			status: 'draft',
			reviewedByOwner: false,
			provenance: { source: 'owner-review', note: 'x' },
		})
		expect(other.review).toMatchObject({ status: 'approved', reviewedByOwner: true })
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
		expect(changed.map(([a, b]) => [a!.trim(), b!.trim()])).toEqual([
			[`sourceDigest: ${HEX_A}`, `sourceDigest: ${HEX_B}`],
			['status: approved', 'status: draft'],
			['reviewedByOwner: true', 'reviewedByOwner: false'],
		])
		expect(yaml).toContain('# the translation contract')
	})

	it('keeps the approval while the digest is the same', () => {
		const yamlText = contractYaml([makeEntry('field-notes', HEX_A)])
		const { yaml } = refreshDigestScalar(yamlText, 'field-notes', HEX_A, SITE)
		expect(parseTranslations(parseYaml(yaml), SITE).translations[0]!.review.status).toBe(
			'approved',
		)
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
