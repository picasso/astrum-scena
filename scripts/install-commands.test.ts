import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
	APPROVE_BUILDS_ARGS,
	installCommands,
	SITE_PEERS,
	SITE_SCRIPTS,
} from '../packages/core/src/cli/commands/init.ts'
import { GATES } from '../packages/core/src/cli/registry.ts'
import { SITE_FORMAT_SCRIPTS, supportedPnpmText } from './build-demo-from-pack.ts'

const CORE_DIR = join(import.meta.dirname, '..', 'packages', 'core')
const CORE = JSON.parse(readFileSync(join(CORE_DIR, 'package.json'), 'utf8')) as {
	name: string
	version: string
	peerDependencies: Record<string, string>
}
// the version the guides write for the current release
const GUIDE_VERSION = '0.y.z'
// the two places a new site takes its first commands from
const GUIDES = ['README.md', join('docs', 'getting-started.md')]
const DEMO = JSON.parse(
	readFileSync(join(CORE_DIR, '..', '..', 'demo', 'package.json'), 'utf8'),
) as { dependencies: Record<string, string>; scripts: Record<string, string> }

// the packed demo installs the site from init with the demo's ranges, the guides with the core's
it('the demo depends on each peer at the range the core declares', () =>
	expect(Object.fromEntries(SITE_PEERS.map((name) => [name, DEMO.dependencies[name]]))).toEqual(
		Object.fromEntries(SITE_PEERS.map((name) => [name, CORE.peerDependencies[name]])),
	))

// CI runs the demo through site.yml, whose gates job runs these scripts of the site
it('the demo runs the format and Markdown scripts init gives a site, and a script per gate', () => {
	for (const script of SITE_FORMAT_SCRIPTS)
		expect(DEMO.scripts[script], script).toBe(SITE_SCRIPTS[script])
	for (const gate of GATES)
		expect(DEMO.scripts[`check:${gate}`], gate).toBe(`astrum-scena check ${gate}`)
})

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
		expect(lines[0]).toBe(
			`pnpm add --save-exact ${CORE.name}@${GUIDE_VERSION} ${peers.join(' ')}`,
		)
	})

	it('approve the build of esbuild before init, as the packed demo does', () =>
		expect(lines.slice(1)).toEqual([
			`pnpm ${APPROVE_BUILDS_ARGS.join(' ')}`,
			'pnpm exec astrum-scena init',
		]))

	it('name the pnpm the site from init is checked on', () =>
		expect(readFileSync(join(CORE_DIR, file), 'utf8').replace(/\s+/g, ' ')).toContain(
			supportedPnpmText(),
		))

	it('are the commands init gives on a root without package.json, but for the version', () =>
		expect(lines).toEqual(installCommands({ ...CORE, version: GUIDE_VERSION })))
})
