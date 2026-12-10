import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { SITE_PEERS } from '../packages/core/src/cli/commands/init.ts'
import { APPROVE_BUILDS_ARGS } from './build-demo-from-pack.ts'

const CORE_DIR = join(import.meta.dirname, '..', 'packages', 'core')
const CORE = JSON.parse(readFileSync(join(CORE_DIR, 'package.json'), 'utf8')) as {
	name: string
	peerDependencies: Record<string, string>
}
// the two places a new site takes its first commands from
const GUIDES = ['README.md', join('docs', 'getting-started.md')]
const DEMO = JSON.parse(
	readFileSync(join(CORE_DIR, '..', '..', 'demo', 'package.json'), 'utf8'),
) as { dependencies: Record<string, string> }

// the packed demo installs the site from init with the demo's ranges, the guides with the core's
it('the demo depends on each peer at the range the core declares', () =>
	expect(Object.fromEntries(SITE_PEERS.map((name) => [name, DEMO.dependencies[name]]))).toEqual(
		Object.fromEntries(SITE_PEERS.map((name) => [name, CORE.peerDependencies[name]])),
	))

// the lines of the `sh` block that adds the core
function installBlock(file: string): string[] {
	const markdown = readFileSync(join(CORE_DIR, file), 'utf8')
	const blocks = [...markdown.matchAll(/```sh\n([\s\S]*?)```/g)]
		.map((block) => block[1]!.trim().split('\n'))
		.filter((lines) => lines.some((line) => line.startsWith('pnpm add ')))
	expect(blocks, file).toHaveLength(1)
	return blocks[0]!
}

describe.each(GUIDES)('the install commands of %s', (file) => {
	const lines = installBlock(file)

	it('pin the core and add each peer at the range the core declares', () => {
		const peers = SITE_PEERS.map((name) => `'${name}@${CORE.peerDependencies[name]}'`)
		expect(lines[0]).toBe(`pnpm add --save-exact ${CORE.name}@0.y.z ${peers.join(' ')}`)
	})

	it('approve the build of esbuild before init, as the packed demo does', () =>
		expect(lines.slice(1)).toEqual([
			`pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`,
			'pnpm exec astrum-scena init',
		]))
})
