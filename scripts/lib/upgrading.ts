import { matchesGlob } from 'node:path'

import { type MarkdownLine, unfencedLines } from './api-surface.ts'

// UPGRADING.md: one `## [<npm version of the core>]` section per breaking release, newest first,
// under `## [Unreleased]`; each section holds `### <names>` entries, one per breaking change, with the
// parts a site needs to make the transition by hand.

export const UPGRADING_FILE = 'UPGRADING.md'
export const UNRELEASED = 'Unreleased'
export const ENTRY_PARTS = ['Before', 'After', 'Order', 'Writers', 'Verify'] as const

export type Version = { major: number; minor: number; patch: number }

export function parseVersion(text: string): Version | undefined {
	const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text)
	if (!match) return undefined
	return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
}

export const formatVersion = ({ major, minor, patch }: Version): string =>
	`${major}.${minor}.${patch}`

// the last release numbered `0.<epic>.<story>` of the story that released it; under that numbering a
// site pinned the version exactly, so any higher 0.y.z could be breaking. After it the core follows
// semver under 1.0.0 too: a breaking release raises the minor (0.y.0), any other the patch
export const LAST_STORY_RELEASE: Version = { major: 0, minor: 8, patch: 5 }

// a bump from a version below the last story release follows the story numbering
const isStoryNumbered = (from: Version): boolean =>
	from.major === 0 && compareVersions(from, LAST_STORY_RELEASE) < 0

// the next breaking release: the next minor under 1.0.0, the next major from it on; under the story
// numbering 1.0.0, since any higher 0.y.z may be breaking as well
export const nextBreaking = (from: Version): Version =>
	from.major === 0 && !isStoryNumbered(from)
		? { major: 0, minor: from.minor + 1, patch: 0 }
		: { major: from.major + 1, minor: 0, patch: 0 }

const STABLE: Version = { major: 1, minor: 0, patch: 0 }

export const breakingHint = (from: Version): string => {
	if (isStoryNumbered(from)) return `a higher 0.y.z or 1.0.0`
	if (from.major === 0) return `${formatVersion(nextBreaking(from))} or 1.0.0`
	return formatVersion(nextBreaking(from))
}

export function isBreakingBump(from: Version, to: Version): boolean {
	if (isStoryNumbered(from) && to.major === 0) return compareVersions(to, from) > 0
	if (from.major === 0 && compareVersions(to, STABLE) === 0) return true
	return compareVersions(to, nextBreaking(from)) === 0
}

// a fix or a compatible feature: a higher patch under 1.0.0 (any higher 0.y.z under the story
// numbering), the minor or the patch within the major from it on
export function isCompatibleBump(from: Version, to: Version): boolean {
	if (compareVersions(to, from) <= 0 || to.major !== from.major) return false
	return from.major !== 0 || isStoryNumbered(from) || to.minor === from.minor
}

// 0.y.z to 1.0.0 declares the core stable; without transitions it needs no UPGRADING.md section
const isStableRelease = (from: Version, to: Version): boolean =>
	from.major === 0 && compareVersions(to, STABLE) === 0

// a section up to the last story release keeps the story numbering: any 0.y.z, and any higher 0.y.z
// after it
const isStorySection = (version: Version): boolean =>
	version.major === 0 && compareVersions(version, LAST_STORY_RELEASE) <= 0

// the version a breaking release can have: 0.y.0 after the last story release, x.0.0 from 1.0.0 on
const isBreakingForm = (version: Version): boolean =>
	isStorySection(version) ||
	(version.major === 0 ? version.patch === 0 : version.minor === 0 && version.patch === 0)

// 1.0.0 may ship without a section, so the first major section after a 0.x one is 1.0.0 or 2.0.0
function followsAsBreaking(older: Version, newer: Version): boolean {
	if (older.major === 0 && newer.major > 0)
		return newer.major <= 2 && newer.minor === 0 && newer.patch === 0
	if (isStorySection(older) && newer.major === 0) return compareVersions(newer, older) > 0
	return isBreakingBump(older, newer)
}

export type UpgradingEntry = {
	// 1-based across the file, the number a failure reports
	index: number
	heading: string
	line: number
	missing: (typeof ENTRY_PARTS)[number][]
}

export type UpgradingSection = {
	heading: string
	version?: Version
	line: number
	entries: UpgradingEntry[]
}

export type UpgradingDocument = { sections: UpgradingSection[]; errors: string[] }

const SECTION_HEADING = /^## \[([^\]]+)\](?: - \d{4}-\d{2}-\d{2})?$/

const partLabel = (part: string) => new RegExp(`^\\*\\*${part}:\\*\\*`)
const ANY_LABEL = new RegExp(`^\\*\\*(?:${ENTRY_PARTS.join('|')}):\\*\\*`)

// a label counts only with text after it on its line, on the next line of its paragraph, or with a
// code fence right below it (fenced lines are not in `body`, so the next line's number jumps)
function hasPart(body: MarkdownLine[], part: string): boolean {
	const label = partLabel(part)
	return body.some(({ text, number }, position) => {
		if (!label.test(text)) return false
		if (text.replace(label, '').trim() !== '') return true
		const next = body[position + 1]
		if (!next) return false
		if (next.number > number + 1) return true
		return next.text.trim() !== '' && !ANY_LABEL.test(next.text)
	})
}

function entryOf(index: number, heading: MarkdownLine, body: MarkdownLine[]): UpgradingEntry {
	return {
		index,
		heading: heading.text.slice(4).trim(),
		line: heading.number,
		missing: ENTRY_PARTS.filter((part) => !hasPart(body, part)),
	}
}

export function parseUpgrading(markdown: string): UpgradingDocument {
	const sections: UpgradingSection[] = []
	const errors: string[] = []
	let section: UpgradingSection | undefined
	let entry: { heading: MarkdownLine; body: MarkdownLine[] } | undefined
	let index = 0
	const close = () => {
		if (entry && section) section.entries.push(entryOf(++index, entry.heading, entry.body))
		entry = undefined
	}
	for (const line of unfencedLines(markdown)) {
		if (/^## /.test(line.text)) {
			close()
			const match = SECTION_HEADING.exec(line.text)
			const heading = match?.[1] ?? ''
			const version = parseVersion(heading)
			if (!match || (heading !== UNRELEASED && !version)) {
				errors.push(
					`line ${line.number}: "${line.text}" is not \`## [${UNRELEASED}]\` or \`## [x.y.z] - YYYY-MM-DD\``,
				)
				section = undefined
				continue
			}
			section = { heading, version, line: line.number, entries: [] }
			sections.push(section)
		} else if (!section) {
			continue
		} else if (/^### /.test(line.text)) {
			close()
			entry = { heading: line, body: [] }
		} else if (entry) {
			entry.body.push(line)
		} else if (line.text.trim() !== '') {
			errors.push(
				`line ${line.number}: text in [${section.heading}] outside a \`### <names>\` entry`,
			)
		}
	}
	close()
	return { sections, errors }
}

// the structure check of `check:upgrading`; `coreVersion` is the version in the core's package.json
export function checkUpgrading(markdown: string, coreVersion: string): string[] {
	const { sections, errors } = parseUpgrading(markdown)
	const core = parseVersion(coreVersion)
	if (!core) errors.push(`the core version "${coreVersion}" is not x.y.z`)
	if (sections[0]?.heading !== UNRELEASED)
		errors.push(`the first section must be \`## [${UNRELEASED}]\``)
	if (sections.filter(({ heading }) => heading === UNRELEASED).length > 1)
		errors.push(`more than one \`## [${UNRELEASED}]\` section`)

	const released = sections.filter(
		(section): section is UpgradingSection & { version: Version } => !!section.version,
	)
	for (const [position, section] of released.entries()) {
		if (section.entries.length === 0)
			errors.push(`line ${section.line}: [${section.heading}] has no entries`)
		if (!isBreakingForm(section.version))
			errors.push(
				`line ${section.line}: [${section.heading}] is not the version of a breaking release (0.y.0 after ${formatVersion(LAST_STORY_RELEASE)}, x.0.0 from 1.0.0 on)`,
			)
		if (core && compareVersions(section.version, core) > 0)
			errors.push(
				`line ${section.line}: [${section.heading}] is above the core version ${coreVersion}`,
			)
		const older = released[position + 1]
		if (older && !followsAsBreaking(older.version, section.version))
			errors.push(
				`line ${section.line}: [${section.heading}] does not follow [${older.heading}] as its breaking release (expected ${breakingHint(older.version)}); sections go newest first, one per breaking release`,
			)
	}

	for (const section of sections)
		for (const entry of section.entries)
			if (entry.missing.length > 0)
				errors.push(
					`entry ${entry.index} "${entry.heading}" (line ${entry.line}) lacks ${entry.missing.map((part) => `**${part}:**`).join(', ')}`,
				)
	return errors
}

export const compareVersions = (a: Version, b: Version): number =>
	a.major - b.major || a.minor - b.minor || a.patch - b.patch

// the entry headings of one section, empty without it; an entry names its breaking changes there
export const sectionHeadings = (markdown: string, heading: string): string[] =>
	parseUpgrading(markdown)
		.sections.filter((section) => section.heading === heading)
		.flatMap((section) => section.entries.map((entry) => entry.heading))

// the entry headings of `base` that `head` no longer has in any section: a transition sites may
// still need is never dropped
export function removedEntries(base: string, head: string): string[] {
	const kept = new Set(
		parseUpgrading(head).sections.flatMap((section) => section.entries.map((e) => e.heading)),
	)
	return parseUpgrading(base)
		.sections.flatMap((section) => section.entries.map((entry) => entry.heading))
		.filter((heading) => !kept.has(heading))
}

// a bump of the core's npm version must be breaking exactly when UPGRADING.md has transitions for it,
// counting the [Unreleased] entries of the merge base (`baseUpgrading`) as pending too
export function versionBumpErrors(
	from: string | undefined,
	to: string | undefined,
	upgrading: string,
	baseUpgrading = '',
): string[] {
	if (from === undefined || to === undefined || from === to) return []
	const before = parseVersion(from)
	const after = parseVersion(to)
	if (!before || !after) return [`the core version ${from} → ${to} is not x.y.z`]
	if (compareVersions(after, before) <= 0)
		return [`the core version ${from} → ${to} does not increase`]
	const breaking = isBreakingBump(before, after)
	const compatible = isCompatibleBump(before, after)
	if (!breaking && !compatible)
		return [
			`${from} → ${to} is neither a fix or compatible release nor the breaking release ${breakingHint(before)}`,
		]
	const unreleased = sectionHeadings(upgrading, UNRELEASED)
	const released = parseUpgrading(upgrading).sections.some((section) => section.heading === to)
	const pending =
		unreleased.length > 0 || released || sectionHeadings(baseUpgrading, UNRELEASED).length > 0
	// under the story numbering a bump is either, and 0.y.z → 1.0.0 may only declare stability; the
	// transitions of UPGRADING.md make it the breaking one
	if (breaking && (pending || !(compatible || isStableRelease(before, after)))) {
		const errors: string[] = []
		if (!released)
			errors.push(
				`the breaking release ${from} → ${to} needs a \`## [${to}]\` section in ${UPGRADING_FILE}`,
			)
		if (unreleased.length > 0)
			errors.push(
				`move the [${UNRELEASED}] entries of ${UPGRADING_FILE} into [${to}], the release they ship in`,
			)
		return errors
	}
	if (pending)
		return [
			`${UPGRADING_FILE} has transitions for ${to}, so ${from} → ${to} must be the breaking release ${breakingHint(before)}`,
		]
	return []
}

// the files npm always packs, whatever `files` says
export const ALWAYS_SHIPPED = ['package.json', 'README.md', 'LICENSE'] as const

const parents = (file: string): string[] =>
	file.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'))

// npm's `files`: a pattern takes a file or a directory with everything under it, a `!` pattern drops
// what an earlier one took, and the last pattern that matches decides. No `files` ships the package
export function isShippedBy(files: readonly string[] | undefined, file: string): boolean {
	if ((ALWAYS_SHIPPED as readonly string[]).includes(file)) return true
	if (files === undefined) return true
	let shipped = false
	for (const raw of files) {
		const negated = raw.startsWith('!')
		const pattern = (negated ? raw.slice(1) : raw).replace(/^\.?\//, '').replace(/\/$/, '')
		if (parents(file).some((path) => matchesGlob(path, pattern))) shipped = !negated
	}
	return shipped
}

// a file is shipped when the `files` of the merge base or of the head ships it, so a change that also
// narrows `files` is still seen; paths are relative to the package
export const shippedFiles = (
	changed: readonly string[],
	...fileLists: (readonly string[] | undefined)[]
): string[] => changed.filter((file) => fileLists.some((files) => isShippedBy(files, file)))

const LISTED_FILES = 10

// any change to what a published package ships is released with a new npm version in the same pull
// request, so main never holds a package npm does not have. `label` names the package: `core` or
// `migrate-wp`
export function unreleasedPackageErrors(
	label: string,
	from: string | undefined,
	to: string | undefined,
	changedShipped: readonly string[],
): string[] {
	if (changedShipped.length === 0 || to === undefined || from !== to) return []
	const listed = changedShipped.slice(0, LISTED_FILES).join(', ')
	const more =
		changedShipped.length > LISTED_FILES
			? ` and ${changedShipped.length - LISTED_FILES} more`
			: ''
	return [
		`the shipped files of the ${label} change (${listed}${more}) but its npm version stays ${to}; bump it in the same pull request (packages/core/docs/versions.md)`,
	]
}

export type PublishedVersion = { name: string; version: string }

// the published packages are released together under one version (ADR-0016)
export function sharedVersionErrors(packages: readonly PublishedVersion[]): string[] {
	if (new Set(packages.map(({ version }) => version)).size <= 1) return []
	return [
		`the published packages must share one npm version: ${packages.map(({ name, version }) => `${name}@${version}`).join(', ')}`,
	]
}

// the manifests of the published packages; one missing or marked `private` is not released
export const PUBLISHED_MANIFESTS = [
	'packages/core/package.json',
	'packages/migrate-wp/package.json',
] as const
export const REPO_MANIFEST = 'package.json'

type Manifest = { name?: string; version?: string; private?: boolean }

// the versions of the published packages, read by `read` (undefined for a missing file)
export function publishedVersions(read: (file: string) => string | undefined): PublishedVersion[] {
	const versions: PublishedVersion[] = []
	for (const file of PUBLISHED_MANIFESTS) {
		const text = read(file)
		if (text === undefined) continue
		const manifest = JSON.parse(text) as Manifest
		if (manifest.private === true) continue
		versions.push({ name: manifest.name ?? file, version: manifest.version ?? '(none)' })
	}
	return versions
}

// the repository takes the version of the core: it equals the npm version of every published package
export function versionErrors(repo: string, packages: readonly PublishedVersion[]): string[] {
	if (packages.every(({ version }) => version === repo)) return []
	return [
		`the repository and the published packages must share one version: repository ${repo}, ${packages.map(({ name, version }) => `${name}@${version}`).join(', ')}`,
	]
}
