import { describe, expect, it } from 'vitest'

import { parseSprintStatus, specKey, specStatus, sprintStatusErrors } from './sprint-status.ts'

const statuses = (entries: Record<string, string>) => new Map(Object.entries(entries))

describe('reading', () => {
	it('reads the development_status map and the quoted status of a spec', () => {
		const map = parseSprintStatus(
			'project: x\ndevelopment_status:\n  epic-6: in-progress\n  6-16-release-gates: done\naction_items: []\n',
		)
		expect([...map]).toEqual([
			['epic-6', 'in-progress'],
			['6-16-release-gates', 'done'],
		])
		expect(specStatus("---\ntitle: 'x'\nstatus: 'in-review'\n---\n\n# x\n")).toBe('in-review')
		expect(specStatus('# no frontmatter\nstatus: done\n')).toBeUndefined()
		expect(specKey('spec-6-4b2-core-config-defaults.md')).toBe('6-4b2-core-config-defaults')
		expect(specKey('deferred-work.md')).toBeUndefined()
	})
	it('fails a file without development_status', () => {
		expect(() => parseSprintStatus('project: x\n')).toThrow('no development_status')
	})
})

describe('spec and key', () => {
	it.each([
		['draft', 'backlog'],
		['draft', 'ready-for-dev'],
		['ready-for-dev', 'ready-for-dev'],
		['in-progress', 'in-progress'],
		['in-review', 'in-progress'],
		['in-review', 'review'],
		['done', 'done'],
	])('passes a %s spec with a %s key', (spec, key) => {
		expect(
			sprintStatusErrors(statuses({ '7-1-docs': key }), [{ key: '7-1-docs', status: spec }]),
		).toEqual([])
	})
	it.each([
		['draft', 'in-progress'],
		['ready-for-dev', 'backlog'],
		['in-progress', 'backlog'],
		['in-review', 'done'],
		['done', 'review'],
	])('fails a %s spec with a %s key', (spec, key) => {
		expect(
			sprintStatusErrors(statuses({ '7-1-docs': key }), [{ key: '7-1-docs', status: spec }]),
		).toEqual([
			expect.stringContaining(`spec-7-1-docs.md is "${spec}", key 7-1-docs is "${key}"`),
		])
	})
	it('fails a spec without a key, and one with an unknown or missing status', () => {
		expect(sprintStatusErrors(statuses({}), [{ key: '7-1-docs', status: 'done' }])).toEqual([
			'spec-7-1-docs.md: no key 7-1-docs in sprint-status',
		])
		expect(
			sprintStatusErrors(statuses({ '7-1-docs': 'done' }), [
				{ key: '7-1-docs', status: 'closed' },
			]),
		).toEqual([expect.stringContaining('spec-7-1-docs.md: status "closed" is not one of')])
		expect(
			sprintStatusErrors(statuses({ '7-1-docs': 'done' }), [
				{ key: '7-1-docs', status: undefined },
			]),
		).toEqual([expect.stringContaining('spec-7-1-docs.md: status "" is not one of')])
	})
	it('reports an inherited property name as an unknown spec status', () => {
		expect(
			sprintStatusErrors(statuses({ '7-1-docs': 'done' }), [
				{ key: '7-1-docs', status: 'constructor' },
			]),
		).toEqual([expect.stringContaining('spec-7-1-docs.md: status "constructor" is not one of')])
	})
	it('fails a key status outside its kind, and a key of no kind', () => {
		expect(
			sprintStatusErrors(
				statuses({
					'epic-7': 'review',
					'7-1-docs': 'optional',
					'epic-7-retrospective': 'backlog',
					notes: 'done',
				}),
				[],
			),
		).toEqual([
			'epic-7: status "review" is not one of backlog, in-progress, done',
			'7-1-docs: status "optional" is not one of backlog, ready-for-dev, in-progress, review, done',
			'epic-7-retrospective: status "backlog" is not one of optional, done',
			'notes: not an epic, story or retrospective key',
		])
	})
})

describe('parent stories', () => {
	const tree = (parent: string, child: string) =>
		statuses({
			'6-2-core-repo-and-demo-site': parent,
			'6-2a-core-skeleton': 'done',
			'6-2-a2-port-core-code': child,
			'6-4-config-overrides': parent,
			'6-4b2-core-config-defaults': child,
		})

	it('passes a done parent of done children and an open parent of an open child', () => {
		expect(sprintStatusErrors(tree('done', 'done'), [])).toEqual([])
		expect(sprintStatusErrors(tree('in-progress', 'review'), [])).toEqual([])
	})
	it('fails a done parent with an open child of either key form', () => {
		expect(sprintStatusErrors(tree('done', 'in-progress'), [])).toEqual([
			'6-2-core-repo-and-demo-site is done, but its children are not: 6-2-a2-port-core-code',
			'6-4-config-overrides is done, but its children are not: 6-4b2-core-config-defaults',
		])
	})
	it('fails an open parent whose children are all done', () => {
		expect(sprintStatusErrors(tree('in-progress', 'done'), [])).toEqual([
			'6-2-core-repo-and-demo-site is "in-progress", but all its children are done',
			'6-4-config-overrides is "in-progress", but all its children are done',
		])
	})
	it('treats a story with a spec, a lettered child and a story without children as no parent', () => {
		const map = statuses({
			'6-1-package-delivery-spike': 'in-progress',
			'6-1b-tailwind-source-boundary': 'done',
			'6-10a-localized-data-shapes': 'backlog',
			'6-2-a2-port-core-code': 'done',
			'6-2-a2b-follow-up': 'backlog',
			'6-17-site-guards': 'backlog',
		})
		expect(
			sprintStatusErrors(map, [{ key: '6-1-package-delivery-spike', status: 'in-progress' }]),
		).toEqual([])
	})
})

describe('epics', () => {
	it('fails a done epic with an open story and passes one whose stories are all done', () => {
		const map = (story: string) =>
			statuses({
				'epic-6': 'done',
				'6-16-release-gates': story,
				'epic-6-retrospective': 'optional',
				'epic-16': 'backlog',
				'16-1-other': 'backlog',
			})
		expect(sprintStatusErrors(map('done'), [])).toEqual([])
		expect(sprintStatusErrors(map('review'), [])).toEqual([
			'epic-6 is done, but its stories are not: 6-16-release-gates',
		])
	})
})
