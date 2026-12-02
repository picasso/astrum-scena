import { parse } from 'yaml'

export const PLANNING_DIR = '_bmad-output/implementation-artifacts'
export const SPRINT_STATUS_FILE = `${PLANNING_DIR}/sprint-status.yaml`

const STORY_STATUSES = ['backlog', 'ready-for-dev', 'in-progress', 'review', 'done']
const EPIC_STATUSES = ['backlog', 'in-progress', 'done']
const RETROSPECTIVE_STATUSES = ['optional', 'done']

// a package of a spec is reviewed while its key is still in-progress
const KEY_STATUSES_OF_SPEC: Record<string, readonly string[]> = {
	draft: ['backlog', 'ready-for-dev'],
	'ready-for-dev': ['ready-for-dev'],
	'in-progress': ['in-progress'],
	'in-review': ['in-progress', 'review'],
	done: ['done'],
}

const EPIC_KEY = /^epic-(\d+)$/
const RETROSPECTIVE_KEY = /^epic-\d+-retrospective$/
export const STORY_KEY = /^(\d+)-(\d+)/
// `<e>-<s>-<slug>`: `6-2a-…` is a child of 6.2, and so is `6-2-a2-…`, not a parent with a slug
const PARENT_KEY = /^\d+-\d+-(?![a-z]\d)/

export type Spec = { key: string; status: string | undefined }

export function parseSprintStatus(text: string): Map<string, string> {
	const document = parse(text) as { development_status?: Record<string, unknown> } | null
	const statuses = document?.development_status
	if (!statuses || typeof statuses !== 'object') throw new Error('no development_status map')
	return new Map(Object.entries(statuses).map(([key, value]) => [key, String(value)]))
}

export function specKey(fileName: string): string | undefined {
	return /^spec-(.+)\.md$/.exec(fileName)?.[1]
}

export function specStatus(markdown: string): string | undefined {
	const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)?.[1]
	if (frontmatter === undefined) return undefined
	const status = (parse(frontmatter) as { status?: unknown } | null)?.status
	return typeof status === 'string' ? status : undefined
}

function childrenOf(key: string, keys: readonly string[]): string[] {
	const [, epic, story] = STORY_KEY.exec(key)!
	const lettered = new RegExp(`^${epic}-${story}[a-z][a-z0-9]*-`)
	const dashed = new RegExp(`^${epic}-${story}-[a-z]\\d[a-z0-9]*-`)
	return keys.filter((other) => other !== key && (lettered.test(other) || dashed.test(other)))
}

function statusErrors(statuses: ReadonlyMap<string, string>): string[] {
	const errors: string[] = []
	for (const [key, status] of statuses) {
		const allowed = EPIC_KEY.test(key)
			? EPIC_STATUSES
			: RETROSPECTIVE_KEY.test(key)
				? RETROSPECTIVE_STATUSES
				: STORY_KEY.test(key)
					? STORY_STATUSES
					: undefined
		if (!allowed) errors.push(`${key}: not an epic, story or retrospective key`)
		else if (!allowed.includes(status))
			errors.push(`${key}: status "${status}" is not one of ${allowed.join(', ')}`)
	}
	return errors
}

export function sprintStatusErrors(
	statuses: ReadonlyMap<string, string>,
	specs: readonly Spec[],
): string[] {
	const errors = statusErrors(statuses)
	for (const { key, status } of specs) {
		const keyStatus = statuses.get(key)
		const allowed =
			status !== undefined && Object.hasOwn(KEY_STATUSES_OF_SPEC, status)
				? KEY_STATUSES_OF_SPEC[status]
				: undefined
		if (!allowed)
			errors.push(
				`spec-${key}.md: status "${status ?? ''}" is not one of ${Object.keys(KEY_STATUSES_OF_SPEC).join(', ')}`,
			)
		else if (keyStatus === undefined)
			errors.push(`spec-${key}.md: no key ${key} in sprint-status`)
		else if (!allowed.includes(keyStatus))
			errors.push(
				`spec-${key}.md is "${status}", key ${key} is "${keyStatus}" (expected ${allowed.join(' or ')})`,
			)
	}
	const keys = [...statuses.keys()]
	const specKeys = new Set(specs.map(({ key }) => key))
	for (const key of keys) {
		if (!PARENT_KEY.test(key) || specKeys.has(key)) continue
		const children = childrenOf(key, keys)
		if (children.length === 0) continue
		const open = children.filter((child) => statuses.get(child) !== 'done')
		const done = statuses.get(key) === 'done'
		if (done && open.length > 0)
			errors.push(`${key} is done, but its children are not: ${open.join(', ')}`)
		if (!done && open.length === 0)
			errors.push(`${key} is "${statuses.get(key)}", but all its children are done`)
	}
	for (const [key, status] of statuses) {
		const epic = EPIC_KEY.exec(key)?.[1]
		if (epic === undefined || status !== 'done') continue
		const open = keys.filter(
			(story) => STORY_KEY.exec(story)?.[1] === epic && statuses.get(story) !== 'done',
		)
		if (open.length > 0)
			errors.push(`${key} is done, but its stories are not: ${open.join(', ')}`)
	}
	return errors
}
