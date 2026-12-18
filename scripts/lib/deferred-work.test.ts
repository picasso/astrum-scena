import { describe, expect, it } from 'vitest'

import {
	deferredLinks,
	historyEntryErrors,
	openEntryErrors,
	parseEntries,
	sourceSpecName,
} from './deferred-work.ts'

const SPEC = '`_bmad-output/implementation-artifacts/spec-6-9c-publication.md`'

const entry = (...fields: string[]) =>
	[`- source_spec: ${SPEC}`, '  summary: a finding', '  evidence: a review', ...fields].join('\n')

const file = (...entries: string[]) =>
	['# Deferred Work', '', 'Intro.', '', ...entries, ''].join('\n')

const statuses = new Map([
	['epic-6', 'in-progress'],
	['6-16-release-gates', 'in-progress'],
	['6-15-contact-and-headers-e2e', 'done'],
	['6-4b2-core-config-defaults', 'backlog'],
])

const EPICS = [
	'## Epic 6: Core',
	'',
	'### Story 6.16: Release gates',
	'',
	'- [ ] Forks follow the policy',
	'      (deferred-work: spec-6-9c-publication.md).',
	'- [ ] A template line (deferred-work: <source_spec>).',
	'',
	'### Story 6.17: Site guards',
	'',
	'- [ ] Something (deferred-work:',
	'      spec-6-2a-core-skeleton-and-leak-gate.md).',
	'',
	'### Story 6.4b2: Defaults',
	'',
	'- [ ] Nothing linked (deferred-work: none, 6.5).',
	'',
	'## Epic 7: Docs',
	'',
	'- [ ] Below the stories (deferred-work: spec-6-9c-publication.md).',
	'',
].join('\n')

const openErrors = (...fields: string[]) =>
	openEntryErrors(parseEntries(file(entry(...fields))), statuses, EPICS)

describe('parsing', () => {
	it('reads entries with their line and fields, skipping the intro', () => {
		const entries = parseEntries(file(entry('  target: triage'), entry('  closed_by: x.md')))
		expect(entries).toHaveLength(2)
		expect(entries[0]).toMatchObject({ line: 5, source: SPEC })
		expect(entries[0]!.fields.map(({ name }) => name)).toEqual([
			'summary',
			'evidence',
			'target',
		])
		expect(entries[1]!.fields.at(-1)).toEqual({ name: 'closed_by', value: 'x.md' })
		expect(sourceSpecName(SPEC)).toBe('spec-6-9c-publication.md')
	})
	it('reads wrapped links and the none marker, skipping the placeholder', () => {
		expect([...deferredLinks(EPICS)].sort()).toEqual([
			'none',
			'spec-6-2a-core-skeleton-and-leak-gate.md',
			'spec-6-9c-publication.md',
		])
	})
})

it('reads entries of a file with CRLF line ends', () => {
	const entries = parseEntries(file(entry('  target: triage')).replaceAll('\n', '\r\n'))
	expect(entries).toHaveLength(1)
	expect(entries[0]!.fields.at(-1)).toEqual({ name: 'target', value: 'triage' })
})

describe('open entries', () => {
	it('passes a story target with a linked criterion, an epic, the backlog and triage', () => {
		expect(openErrors('  target: story 6-16-release-gates')).toEqual([])
		expect(openErrors('  target: epic 9')).toEqual([])
		expect(openErrors('  target: backlog')).toEqual([])
		expect(openErrors('  target: triage')).toEqual([])
	})
	it.each([
		[[], '0 target: fields, expected exactly one'],
		[['  target: triage', '  target: epic 7'], '2 target: fields, expected exactly one'],
		[['  target: wontfix: obsolete'], 'target wontfix in the open file'],
		[['  target: story 6.16'], 'target story 6.16 is not in sprint-status'],
		[['  target: later'], 'target "later" is not story <key>'],
		[['  target: story 6-20-unknown'], 'target story 6-20-unknown is not in sprint-status'],
		[
			['  target: story 6-15-contact-and-headers-e2e'],
			'target story 6-15-contact-and-headers-e2e is done',
		],
		[['  target: story epic-6'], 'no section for story epic-6 in epics.md'],
		[
			['  target: story 6-4b2-core-config-defaults'],
			'story 6-4b2-core-config-defaults in epics.md has no criterion with (deferred-work: spec-6-9c-publication.md)',
		],
	])('fails %j', (fields, message) => {
		expect(openErrors(...fields)).toEqual([expect.stringContaining(message)])
		expect(openErrors(...fields)[0]).toMatch(/^line 5 \(spec-6-9c-publication\.md\): /)
	})
	it('fails a closed entry left in the open file', () => {
		expect(openErrors('  closed_by: spec-6-16-release-gates.md', '  target: triage')).toEqual([
			expect.stringContaining('closed_by in the open file'),
		])
	})
	it('fails a story whose criterion links another spec', () => {
		const other = file(entry('  target: story 6-17-site-guards'))
		expect(
			openEntryErrors(parseEntries(other), new Map([['6-17-site-guards', 'backlog']]), EPICS),
		).toEqual([
			expect.stringContaining(
				'has no criterion with (deferred-work: spec-6-9c-publication.md)',
			),
		])
	})
})

describe('entries without a source spec', () => {
	const none = (epics: string) =>
		openEntryErrors(
			parseEntries(
				'- source_spec: none\n  summary: split work\n  target: story 6-4b2-core-config-defaults\n',
			),
			statuses,
			epics,
		)
	it('passes a story section with a (deferred-work: none…) marker', () => {
		expect(none(EPICS)).toEqual([])
	})
	it('fails a story section without the marker', () => {
		expect(none(EPICS.replace('(deferred-work: none, 6.5)', ''))).toEqual([
			'line 1 (none): story 6-4b2-core-config-defaults in epics.md has no criterion with (deferred-work: none)',
		])
	})
})

describe('history entries', () => {
	it('passes closed and wontfix entries and fails one that is neither', () => {
		const entries = parseEntries(
			file(
				entry('  closed_by: spec-6-16-release-gates.md'),
				entry('  target: wontfix: out of scope'),
				entry('  target: story 6-16-release-gates'),
				entry('  target: wontfix:'),
				entry('  closed_by:'),
			),
		)
		expect(historyEntryErrors(entries)).toEqual([
			'line 13 (spec-6-9c-publication.md): neither closed_by nor target: wontfix: <reason>',
			'line 17 (spec-6-9c-publication.md): neither closed_by nor target: wontfix: <reason>',
			'line 21 (spec-6-9c-publication.md): neither closed_by nor target: wontfix: <reason>',
		])
	})
})
