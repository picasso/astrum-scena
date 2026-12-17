import { describe, expect, it } from 'vitest'

import {
	packageVersionErrors,
	releaseSteps,
	releaseVersionErrors,
	runSteps,
} from './release-check.ts'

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

describe('package versions', () => {
	it('passes an unchanged core and a core released as 0.<epic>.<story> of the repository', () => {
		expect(packageVersionErrors('core', '1.6.15', '0.6.15', '0.6.15')).toEqual([])
		expect(packageVersionErrors('core', '1.6.16', '0.6.15', '0.6.16')).toEqual([])
		expect(packageVersionErrors('core', '1.6.16', undefined, '0.6.16')).toEqual([])
	})
	it('fails a core version that is not the story of the repository version', () => {
		expect(packageVersionErrors('core', '1.6.15', '0.6.15', '0.6.16')).toEqual([
			'the core version 0.6.15 → 0.6.16 is not 0.6.15, the 0.<epic>.<story> of the repository version 1.6.15',
		])
		expect(packageVersionErrors('core', '1.6.16', undefined, '0.7.0')).toEqual([
			expect.stringContaining('the core version (none) → 0.7.0 is not 0.6.16'),
		])
		expect(packageVersionErrors('core', 'next', '0.6.15', '0.6.16')).toEqual([
			'the repository version "next" is not <major>.<minor>.<patch>',
		])
	})
	it('names migrate-wp when its version is not the story of the repository version', () => {
		expect(packageVersionErrors('migrate-wp', '1.8.1', '0.0.0', '0.8.1')).toEqual([])
		expect(packageVersionErrors('migrate-wp', '1.8.1', '0.0.0', '0.8.0')).toEqual([
			'the migrate-wp version 0.0.0 → 0.8.0 is not 0.8.1, the 0.<epic>.<story> of the repository version 1.8.1',
		])
	})
	it('fails packages that leave the release with different versions, naming both', () => {
		const core = { label: 'core', name: '@scope/core', from: '0.8.3', to: '0.8.4' }
		const migrateWp = { label: 'migrate-wp', name: '@scope/migrate-wp', from: '0.8.3' }
		expect(releaseVersionErrors('1.8.4', [core, { ...migrateWp, to: '0.8.4' }])).toEqual([])
		const errors = releaseVersionErrors('1.8.4', [core, { ...migrateWp, to: '0.8.3' }])
		expect(errors).toEqual([
			expect.stringContaining('@scope/core@0.8.4, @scope/migrate-wp@0.8.3'),
		])
	})
})
