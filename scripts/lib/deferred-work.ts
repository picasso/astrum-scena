import path from 'node:path'

import { PLANNING_DIR } from './sprint-status.ts'

export const DEFERRED_WORK_FILE = `${PLANNING_DIR}/deferred-work.md`
export const DEFERRED_HISTORY_FILE = `${PLANNING_DIR}/deferred-work-history.md`
export const EPICS_FILE = '_bmad-output/planning-artifacts/epics.md'

export type Entry = {
	line: number
	source: string
	fields: { name: string; value: string }[]
}

const ENTRY_START = /^- source_spec:\s*(.*)$/
const FIELD = /^ {2}([a-z_]+):\s?(.*)$/

export function parseEntries(markdown: string): Entry[] {
	const entries: Entry[] = []
	markdown.split(/\r?\n/).forEach((text, index) => {
		const start = ENTRY_START.exec(text)
		if (start) {
			entries.push({ line: index + 1, source: start[1]!.trim(), fields: [] })
			return
		}
		const field = FIELD.exec(text)
		if (field && entries.length > 0)
			entries.at(-1)!.fields.push({ name: field[1]!, value: field[2]!.trim() })
	})
	return entries
}

const values = (entry: Entry, name: string) =>
	entry.fields.filter((field) => field.name === name).map(({ value }) => value)

export const sourceSpecName = (source: string) => path.basename(source.replace(/^`|`$/g, ''))

// `Story <e>.<s>` heading of a key `<e>-<s>-…`, `<e>-<s><letters>-…` included
function storyHeading(key: string): string | undefined {
	const match = /^(\d+)-(\d+(?:[a-z][a-z0-9]*)?)-/.exec(key)
	return match ? `Story ${match[1]}.${match[2]}` : undefined
}

function storySection(epics: string, key: string): string | undefined {
	const heading = storyHeading(key)
	if (!heading) return undefined
	const lines = epics.split('\n')
	const start = lines.findIndex((line) => line.startsWith(`### ${heading}:`))
	if (start === -1) return undefined
	const end = lines.findIndex((line, index) => index > start && /^#{2,3} /.test(line))
	return lines.slice(start, end === -1 ? undefined : end).join('\n')
}

// a link may wrap after `deferred-work:`; `<source_spec>` is not a link, and `(deferred-work: none…)`
// marks a criterion for an entry without a source spec
export function deferredLinks(text: string): Set<string> {
	const links = new Set<string>()
	for (const match of text.matchAll(/\(deferred-work:\s+([^)]*)\)/g)) {
		const tokens = match[1]!.split(/[\s,]+/)
		if (tokens[0] === 'none') links.add('none')
		for (const token of tokens) if (/^[\w.-]+\.md$/.test(token)) links.add(token)
	}
	return links
}

const at = (entry: Entry) => `line ${entry.line} (${sourceSpecName(entry.source)})`

export function openEntryErrors(
	entries: readonly Entry[],
	statuses: ReadonlyMap<string, string>,
	epics: string,
): string[] {
	const errors: string[] = []
	for (const entry of entries) {
		if (values(entry, 'closed_by').length > 0)
			errors.push(`${at(entry)}: closed_by in the open file — move the entry to the history`)
		const targets = values(entry, 'target')
		if (targets.length !== 1) {
			errors.push(`${at(entry)}: ${targets.length} target: fields, expected exactly one`)
			continue
		}
		const target = targets[0]!
		if (target === 'triage' || target === 'backlog' || /^epic \d+$/.test(target)) continue
		if (/^wontfix:/.test(target)) {
			errors.push(
				`${at(entry)}: target wontfix in the open file — move the entry to the history`,
			)
			continue
		}
		const key = /^story (\S+)$/.exec(target)?.[1]
		if (key === undefined) {
			errors.push(
				`${at(entry)}: target "${target}" is not story <key>, epic <N>, backlog, triage or wontfix: <reason>`,
			)
			continue
		}
		const status = statuses.get(key)
		if (status === undefined) {
			errors.push(`${at(entry)}: target story ${key} is not in sprint-status`)
			continue
		}
		if (status === 'done') {
			errors.push(`${at(entry)}: target story ${key} is done`)
			continue
		}
		const section = storySection(epics, key)
		const name = sourceSpecName(entry.source)
		if (section === undefined)
			errors.push(`${at(entry)}: no section for story ${key} in epics.md`)
		else if (!deferredLinks(section).has(name))
			errors.push(
				`${at(entry)}: story ${key} in epics.md has no criterion with (deferred-work: ${name})`,
			)
	}
	return errors
}

export function historyEntryErrors(entries: readonly Entry[]): string[] {
	return entries
		.filter(
			(entry) =>
				!values(entry, 'closed_by').some((value) => value !== '') &&
				!values(entry, 'target').some((target) => /^wontfix:\s*\S/.test(target)),
		)
		.map((entry) => `${at(entry)}: neither closed_by nor target: wontfix: <reason>`)
}
