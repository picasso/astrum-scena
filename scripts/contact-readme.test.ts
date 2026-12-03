import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { PRESET_CONFIGS } from '../packages/core/src/cli/install/configs.ts'
import { CONSUMER_ENV } from '../packages/core/src/consumer-env.ts'

const ROOT = join(import.meta.dirname, '..')
const README = readFileSync(join(ROOT, 'packages', 'core', 'README.md'), 'utf8')
const CORE = (
	JSON.parse(readFileSync(join(ROOT, 'packages', 'core', 'package.json'), 'utf8')) as {
		name: string
	}
).name

function contactSection(): string {
	const start = README.indexOf('\n## Contact form\n')
	if (start < 0) throw new Error('the README has no Contact form section')
	const end = README.indexOf('\n## ', start + 1)
	return README.slice(start, end < 0 ? undefined : end)
}

// each `ts` block of the section opens with a comment naming the file it quotes
function quotedBlocks(section: string): { file: string; code: string }[] {
	return [...section.matchAll(/```ts\n\/\/ (\S+)\n([\s\S]*?)```/g)].map((block) => ({
		file: block[1]!,
		code: block[2]!,
	}))
}

describe('the Contact form section of the core README', () => {
	it('quotes the wrappers install writes, once each, as the demo has them', () => {
		const wrappers = PRESET_CONFIGS.filter((config) => config.kind === 'wrapper')
		const quoted = quotedBlocks(contactSection())
		expect(quoted.map(({ file }) => file)).toEqual(wrappers.map((config) => config.file))
		for (const config of wrappers) {
			const code = quoted.find(({ file }) => file === config.file)!.code
			expect(code, config.file).toBe(config.content(CORE))
			expect(readFileSync(join(ROOT, 'demo', config.file), 'utf8'), config.file).toBe(code)
		}
	})

	it('names exactly the public contact variables of consumer-env', () => {
		const named = new Set(contactSection().match(/\b(?:TURNSTILE|TELEGRAM)_[A-Z_]+\b/g))
		const publicContact = Object.entries(CONSUMER_ENV)
			.filter(([name, scope]) => scope === 'public' && /^(?:TURNSTILE|TELEGRAM)_/.test(name))
			.map(([name]) => name)
		expect([...named].sort()).toEqual(publicContact.sort())
	})
})
