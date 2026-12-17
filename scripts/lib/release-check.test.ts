import { describe, expect, it } from 'vitest'

import { releaseSteps, runSteps } from './release-check.ts'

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
			{ name: 'package versions' },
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
