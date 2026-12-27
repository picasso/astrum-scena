import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { CORE_ROOT } from '../core-root.ts'
import { buildCommit, loadBuildInfo, readPackageVersion } from './build-info.ts'

const scratch: string[] = []
afterAll(() => {
	for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})
function site(manifest?: string): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'astrum-scena-build-info-'))
	scratch.push(dir)
	if (manifest !== undefined) writeFileSync(path.join(dir, 'package.json'), manifest)
	return dir
}

const SHA = 'c'.repeat(40)

describe('the commit of the build', () => {
	it('is the one CI names, else the one of git', () => {
		const repo = site()
		const git = (...args: string[]) =>
			execFileSync(
				'git',
				['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
				{ cwd: repo, encoding: 'utf8' },
			).trim()
		git('init', '-q')
		git('commit', '-q', '--allow-empty', '--no-verify', '-m', 'test')
		expect(buildCommit(repo, { GITHUB_SHA: SHA })).toBe(SHA)
		expect(buildCommit(repo, {})).toBe(git('rev-parse', 'HEAD'))
		expect(buildCommit(repo, { GITHUB_SHA: '' })).toBe(git('rev-parse', 'HEAD'))
	})

	it('is unknown outside CI and git, and never something that is no commit', () => {
		expect(buildCommit(site(), {})).toBeUndefined()
		expect(buildCommit(site(), { GITHUB_SHA: 'main' })).toBeUndefined()
	})
})

describe('the versions', () => {
	const load = (siteRoot: string, showsVersion: boolean) =>
		loadBuildInfo({ siteRoot, coreRoot: CORE_ROOT, showsVersion, env: {} })

	it('come from the package.json of the site and of the core', () => {
		expect(load(site('{"version":"2.4.0"}'), true)).toEqual({
			commit: undefined,
			siteVersion: '2.4.0',
			coreVersion: readPackageVersion(CORE_ROOT),
		})
	})

	it.each([
		['no version', '{}', 'missing a string "version"'],
		['no package.json', undefined, 'ENOENT'],
	])('fail for a site with %s only while the footer shows them', (_, manifest, reason) => {
		const root = site(manifest)
		expect(load(root, false).siteVersion).toBeUndefined()
		expect(() => load(root, true)).toThrow(
			/^footer\.version of site\.yaml shows the site's version from its package\.json: /,
		)
		expect(() => load(root, true)).toThrow(reason)
	})
})
