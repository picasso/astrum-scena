import { describe, expect, it } from 'vitest'

import { coreVersionErrors, releaseSteps, runSteps } from './release-check.ts'

describe('steps', () => {
	it('runs the release gates against origin/main, the identity gate with the list required', () => {
		expect(releaseSteps('node')).toEqual([
			{
				name: 'check:api-breaking',
				command: ['pnpm', 'check:api-breaking', '--base', 'origin/main'],
			},
			{
				name: 'commit messages',
				command: [
					'node',
					'--experimental-strip-types',
					'--env-file-if-exists=.env',
					'scripts/check-commit-msg.ts',
					'--range',
					'origin/main..HEAD',
				],
			},
			{ name: 'core version' },
			{ name: 'check:upgrading', command: ['pnpm', 'check:upgrading'] },
			{ name: 'check:identity', command: ['pnpm', 'check:identity', '--require-list'] },
		])
	})
	it('stops at the first failing step and names it', () => {
		const ran: string[] = []
		const steps = [{ name: 'a' }, { name: 'b' }, { name: 'c' }]
		expect(runSteps(steps, ({ name }) => (ran.push(name), name !== 'b'))).toBe('b')
		expect(ran).toEqual(['a', 'b'])
		expect(runSteps(steps, () => true)).toBeUndefined()
	})
})

describe('core version', () => {
	it('passes an unchanged core and a core released as 0.<epic>.<story> of the repository', () => {
		expect(coreVersionErrors('1.6.15', '0.6.15', '0.6.15')).toEqual([])
		expect(coreVersionErrors('1.6.16', '0.6.15', '0.6.16')).toEqual([])
		expect(coreVersionErrors('1.6.16', undefined, '0.6.16')).toEqual([])
	})
	it('fails a core version that is not the story of the repository version', () => {
		expect(coreVersionErrors('1.6.15', '0.6.15', '0.6.16')).toEqual([
			'the core version 0.6.15 → 0.6.16 is not 0.6.15, the 0.<epic>.<story> of the repository version 1.6.15',
		])
		expect(coreVersionErrors('1.6.16', undefined, '0.7.0')).toEqual([
			expect.stringContaining('the core version (none) → 0.7.0 is not 0.6.16'),
		])
		expect(coreVersionErrors('next', '0.6.15', '0.6.16')).toEqual([
			'the repository version "next" is not <major>.<minor>.<patch>',
		])
	})
})
