import { z } from 'astro/zod'

import { assertSchemaVersion } from '../config/schema-version.ts'
import { validate } from '../config/yaml-file.ts'

// the owner's accepted findings: a check that would otherwise fail a known, intentional result names
// the record instead of asking every agent to "fix" it. The core ships decisions about its own
// components; a site adds its own in `accepted-findings.yaml`. A finding with no record fails; a
// record that matches nothing only warns. Sites never drop a core record.

export const ACCEPTED_FINDINGS_PATH = 'accepted-findings.yaml'
export const CORE_ACCEPTED_FINDINGS_PATH = 'src/accepted-findings.yaml'

export const FINDING_THEMES = ['dark', 'light'] as const
export type FindingTheme = (typeof FINDING_THEMES)[number]

export const FINDING_CHECKS = ['lighthouse', 'contrast'] as const
export type FindingCheck = (typeof FINDING_CHECKS)[number]

// a record selector is a sequence of simple compounds: a tag, a class or an id, separated by spaces
const COMPOUND = /^(?:[a-z][a-z0-9-]*|\.[A-Za-z_][\w-]*|#[A-Za-z_][\w-]*)$/

export const isFindingSelector = (selector: string): boolean => {
	const parts = selector.trim().split(/\s+/)
	return parts.length > 0 && parts.every((part) => COMPOUND.test(part))
}

const reason = z
	.string()
	.trim()
	.min(1)
	.meta({ description: 'Why this result is an intentional decision of the owner.' })

const theme = z.enum(FINDING_THEMES).meta({
	description:
		'The theme the record matches in: required in a `contrast` record; a `lighthouse` record without it matches in both.',
})

const CHECK_DESCRIPTION =
	'The check the record answers: `lighthouse` for a Lighthouse accessibility finding, `contrast` for a `check contrast` pair below its ratio.'

const lighthouseFindingSchema = z
	.object({
		check: z.literal('lighthouse').meta({ description: CHECK_DESCRIPTION }),
		audit: z.string().min(1).meta({
			description: 'A `lighthouse` record only: the audit id, such as `color-contrast`.',
		}),
		selector: z
			.string()
			.refine(
				isFindingSelector,
				'a sequence of tag, .class or #id compounds separated by spaces',
			)
			.optional()
			.meta({
				description:
					'A `lighthouse` record only: compounds (`tag`, `.class`, `#id`) separated by spaces; they match when they appear in that order in the Lighthouse node selector. Omit only for an audit that reports no elements.',
			}),
		theme: theme.optional(),
		reason,
	})
	.strict()

const contrastFindingSchema = z
	.object({
		check: z.literal('contrast').meta({ description: CHECK_DESCRIPTION }),
		theme,
		text: z.string().min(1).meta({
			description:
				'A `contrast` record only: the text token of the pair, such as `--color-foreground`.',
		}),
		background: z.string().min(1).meta({
			description:
				'A `contrast` record only: the background token of the pair, such as `--color-background`.',
		}),
		reason,
	})
	.strict()

export const acceptedFindingSchema = z.discriminatedUnion('check', [
	lighthouseFindingSchema,
	contrastFindingSchema,
])

export const acceptedFindingsSchema = z
	.object({
		schemaVersion: z.literal(1).meta({
			description:
				'The version of the file format; the core rejects a missing or unsupported one.',
		}),
		findings: z.array(acceptedFindingSchema).meta({
			description:
				'The accepted findings of this file. Each record names its check and the keys that check matches on.',
		}),
	})
	.strict()
	.meta({
		description:
			'Findings the owner accepts as intentional. The core ships `src/accepted-findings.yaml`; a site may add `accepted-findings.yaml` at its root. A missing site file is an empty list. A site never removes a core record.',
	})

export type LighthouseFinding = z.infer<typeof lighthouseFindingSchema>
export type ContrastFinding = z.infer<typeof contrastFindingSchema>
export type AcceptedFinding = z.infer<typeof acceptedFindingSchema>
export type AcceptedFindingsFile = z.infer<typeof acceptedFindingsSchema>

export type ResolvedFinding<T extends AcceptedFinding = AcceptedFinding> = T & {
	file: string
	index: number
}

export function parseAcceptedFindings(
	raw: unknown,
	filePath = ACCEPTED_FINDINGS_PATH,
): AcceptedFindingsFile {
	assertSchemaVersion(raw, filePath, acceptedFindingsSchema)
	return validate(acceptedFindingsSchema, raw, filePath)
}

export const resolveFindings = (file: AcceptedFindingsFile, filePath: string): ResolvedFinding[] =>
	file.findings.map((finding, index) => ({ ...finding, file: filePath, index }))

// core records first, then the site's; a site file that is missing contributes nothing
export function mergeAcceptedFindings(
	core: AcceptedFindingsFile,
	site: AcceptedFindingsFile | undefined,
	corePath = CORE_ACCEPTED_FINDINGS_PATH,
	sitePath = ACCEPTED_FINDINGS_PATH,
): ResolvedFinding[] {
	return [
		...resolveFindings(core, corePath),
		...(site === undefined ? [] : resolveFindings(site, sitePath)),
	]
}

export const lighthouseFindings = (
	findings: readonly ResolvedFinding[],
): ResolvedFinding<LighthouseFinding>[] =>
	findings.filter(
		(finding): finding is ResolvedFinding<LighthouseFinding> => finding.check === 'lighthouse',
	)

export const contrastFindings = (
	findings: readonly ResolvedFinding[],
): ResolvedFinding<ContrastFinding>[] =>
	findings.filter(
		(finding): finding is ResolvedFinding<ContrastFinding> => finding.check === 'contrast',
	)

type NodeCompound = { tag?: string; id?: string; classes: readonly string[] }

// lighthouse writes `div.note > p > a:nth-child(1)`; combinators and pseudos are not part of a record
const NODE_COMPOUND = /([a-zA-Z][\w-]*)?(#[A-Za-z_][\w-]*)?((?:\.[A-Za-z_][\w-]*)*)/

function parseNodeSelector(selector: string): NodeCompound[] {
	return selector
		.split(/\s*[>+~]\s*|\s+/)
		.map((part) => part.replace(/::?[\w-]+(?:\([^)]*\))?/g, '').trim())
		.filter((part) => part !== '')
		.map((part) => {
			const match = NODE_COMPOUND.exec(part)
			const classes = match?.[3] ? match[3].slice(1).split('.').filter(Boolean) : []
			return {
				...(match?.[1] ? { tag: match[1].toLowerCase() } : {}),
				...(match?.[2] ? { id: match[2].slice(1) } : {}),
				classes,
			}
		})
}

const compoundMatches = (want: string, node: NodeCompound): boolean => {
	if (want.startsWith('.')) return node.classes.includes(want.slice(1))
	if (want.startsWith('#')) return node.id === want.slice(1)
	return node.tag === want
}

// every record compound appears in order in the Lighthouse node path
export function selectorMatches(record: string, nodeSelector: string): boolean {
	const want = record.trim().split(/\s+/)
	const path = parseNodeSelector(nodeSelector)
	let at = 0
	for (const compound of path) {
		if (compoundMatches(want[at]!, compound)) at += 1
		if (at === want.length) return true
	}
	return false
}

const themeMatches = (record: { theme?: FindingTheme }, theme: FindingTheme | undefined): boolean =>
	record.theme === undefined || theme === undefined || record.theme === theme

// every record that accepts the result: a core and a site record may both match one element
export function matchingLighthouseFindings(
	findings: readonly ResolvedFinding<LighthouseFinding>[],
	audit: string,
	selector: string | undefined,
	theme: FindingTheme | undefined,
): ResolvedFinding<LighthouseFinding>[] {
	return findings.filter((finding) => {
		if (finding.audit !== audit || !themeMatches(finding, theme)) return false
		if (selector === undefined) return finding.selector === undefined
		return finding.selector !== undefined && selectorMatches(finding.selector, selector)
	})
}

export const matchLighthouseFinding = (
	findings: readonly ResolvedFinding<LighthouseFinding>[],
	audit: string,
	selector: string | undefined,
	theme: FindingTheme | undefined,
): ResolvedFinding<LighthouseFinding> | undefined =>
	matchingLighthouseFindings(findings, audit, selector, theme)[0]

export function matchContrastFinding(
	findings: readonly ResolvedFinding<ContrastFinding>[],
	theme: FindingTheme,
	text: string,
	background: string,
): ResolvedFinding<ContrastFinding> | undefined {
	return findings.find(
		(finding) =>
			finding.theme === theme && finding.text === text && finding.background === background,
	)
}

export const findingKey = (finding: ResolvedFinding): string =>
	finding.check === 'lighthouse'
		? `${finding.file}#${finding.index}:lighthouse:${finding.audit}:${finding.selector ?? ''}:${finding.theme ?? ''}`
		: `${finding.file}#${finding.index}:contrast:${finding.theme}:${finding.text}:${finding.background}`

export const describeFinding = (finding: ResolvedFinding): string =>
	finding.check === 'lighthouse'
		? `${finding.file} lighthouse ${finding.audit}${finding.selector === undefined ? '' : ` ${finding.selector}`}${finding.theme === undefined ? '' : ` ${finding.theme}`}`
		: `${finding.file} contrast ${finding.theme} ${finding.text} on ${finding.background}`
