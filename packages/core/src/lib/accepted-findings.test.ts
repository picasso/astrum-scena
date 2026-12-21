import { describe, expect, it } from 'vitest'

import { readYaml } from '../config/yaml-file.ts'
import { CORE_ROOT } from '../core-root.ts'
import {
	type AcceptedFindingsFile,
	CORE_ACCEPTED_FINDINGS_PATH,
	matchContrastFinding,
	matchingLighthouseFindings,
	matchLighthouseFinding,
	mergeAcceptedFindings,
	parseAcceptedFindings,
	selectorMatches,
} from './accepted-findings.ts'

const FILE: AcceptedFindingsFile = {
	schemaVersion: 1,
	findings: [
		{
			check: 'lighthouse',
			audit: 'color-contrast',
			selector: '.site-footer__copyright span',
			reason: 'the faded copyright is an owner decision',
		},
		{
			check: 'contrast',
			theme: 'light',
			text: '--color-link',
			background: '--color-background',
			reason: 'the light link is an owner decision',
		},
	],
}

describe('parseAcceptedFindings', () => {
	it('accepts the file it describes', () => {
		expect(parseAcceptedFindings(FILE)).toEqual(FILE)
	})

	it('names the file and the field of each error', () => {
		const fails = (value: unknown, message: string) =>
			expect(() => parseAcceptedFindings(value)).toThrow(message)
		fails(
			{ findings: FILE.findings },
			'accepted-findings.yaml: missing schemaVersion; supported: 1',
		)
		fails({ ...FILE, extra: true }, 'accepted-findings.yaml: extra: unrecognized key')
		fails(
			{
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'color-contrast',
						selector: '.site-footer__copyright span',
					},
				],
			},
			'accepted-findings.yaml: findings.0.reason:',
		)
		fails(
			{
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'color-contrast',
						selector: '.site-footer__copyright span',
						reason: '   ',
					},
				],
			},
			'accepted-findings.yaml: findings.0.reason:',
		)
		fails(
			{
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'color-contrast',
						selector: 'div > span',
						reason: 'bad selector',
					},
				],
			},
			'accepted-findings.yaml: findings.0.selector:',
		)
	})
})

describe('selectorMatches', () => {
	it('matches compounds in order in a Lighthouse node path', () => {
		expect(
			selectorMatches(
				'.site-footer__copyright span',
				'footer.site-footer > div.site-footer__wrap > p.site-footer__copyright > span',
			),
		).toBe(true)
		expect(
			selectorMatches(
				'.photo__tag',
				'div.photo__text > div.photo__meta > ul.photo__tags > li.photo__tag',
			),
		).toBe(true)
		expect(selectorMatches('.photo__tag', 'li.photo__tag--dimension')).toBe(false)
		expect(
			selectorMatches('span .site-footer__copyright', 'p.site-footer__copyright > span'),
		).toBe(false)
	})
})

describe('mergeAcceptedFindings', () => {
	it('keeps the core records and adds the site records', () => {
		const merged = mergeAcceptedFindings(FILE, {
			schemaVersion: 1,
			findings: [
				{
					check: 'lighthouse',
					audit: 'color-contrast',
					selector: '.contact-form__submit',
					reason: 'the demo submit button',
				},
			],
		})
		expect(merged).toHaveLength(3)
		expect(merged[0]!.file).toBe('src/accepted-findings.yaml')
		expect(merged[2]!.file).toBe('accepted-findings.yaml')
	})

	it('treats a missing site file as an empty list', () => {
		expect(mergeAcceptedFindings(FILE, undefined)).toHaveLength(2)
	})
})

describe('matchLighthouseFinding', () => {
	const findings = mergeAcceptedFindings(FILE, undefined).filter(
		(finding) => finding.check === 'lighthouse',
	)

	it('matches a node selector against a record without a URL', () => {
		expect(
			matchLighthouseFinding(
				findings,
				'color-contrast',
				'footer.site-footer > p.site-footer__copyright > span',
				'dark',
			)?.selector,
		).toBe('.site-footer__copyright span')
	})

	it('matches an audit without elements only to a record without a selector', () => {
		const bare = mergeAcceptedFindings(
			{
				schemaVersion: 1,
				findings: [
					{
						check: 'lighthouse',
						audit: 'html-has-lang',
						reason: 'the audit reports no elements',
					},
				],
			},
			undefined,
		).filter((finding) => finding.check === 'lighthouse')
		expect(matchLighthouseFinding(bare, 'html-has-lang', undefined, 'dark')).toBeDefined()
		expect(matchLighthouseFinding(bare, 'html-has-lang', 'html', 'dark')).toBeUndefined()
	})

	it('names every record that accepts the element, the core one and the site one', () => {
		const both = mergeAcceptedFindings(FILE, {
			schemaVersion: 1,
			findings: [
				{
					check: 'lighthouse',
					audit: 'color-contrast',
					selector: '.site-footer__copyright',
					reason: 'the site accepts the same element',
				},
			],
		}).filter((finding) => finding.check === 'lighthouse')
		const node = 'p.site-footer__copyright > span'
		expect(
			matchingLighthouseFindings(both, 'color-contrast', node, 'dark').map(
				(finding) => finding.file,
			),
		).toEqual(['src/accepted-findings.yaml', 'accepted-findings.yaml'])
		expect(matchLighthouseFinding(both, 'color-contrast', node, 'dark')?.file).toBe(
			'src/accepted-findings.yaml',
		)
	})
})

// the contact form colors are the owner's decision for every site, so the core list carries them
describe('the core list', () => {
	const core = mergeAcceptedFindings(
		parseAcceptedFindings(
			readYaml(CORE_ROOT, CORE_ACCEPTED_FINDINGS_PATH),
			CORE_ACCEPTED_FINDINGS_PATH,
		),
		undefined,
	).filter((finding) => finding.check === 'lighthouse')
	const accepts = (node: string, theme: 'dark' | 'light') =>
		matchLighthouseFinding(core, 'color-contrast', node, theme)?.file

	it.each(['dark', 'light'] as const)(
		'accepts the contact form subheading, its link and the submit button in the %s theme',
		(theme) => {
			for (const node of [
				'div.note > div.contact-form__subheading-copy > p',
				'div.note > div.contact-form__subheading-copy > p > a',
				'form.contact-form > div.contact-form__actions > button.contact-form__submit',
			]) {
				expect(accepts(node, theme), node).toBe(CORE_ACCEPTED_FINDINGS_PATH)
			}
		},
	)

	it('leaves the other contact form text to its own record', () => {
		expect(
			accepts(
				'form.contact-form > div.contact-form__field > label.contact-form__label',
				'dark',
			),
		).toBeUndefined()
		expect(accepts('form.contact-form > div.note > span.note__icon', 'dark')).toBeUndefined()
	})
})

describe('matchContrastFinding', () => {
	it('matches the theme and the token pair', () => {
		const findings = mergeAcceptedFindings(FILE, undefined).filter(
			(finding) => finding.check === 'contrast',
		)
		expect(
			matchContrastFinding(findings, 'light', '--color-link', '--color-background')?.reason,
		).toBe('the light link is an owner decision')
		expect(
			matchContrastFinding(findings, 'dark', '--color-link', '--color-background'),
		).toBeUndefined()
	})
})
