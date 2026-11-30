import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { CONSUMER_ENV } from '../packages/core/src/consumer-env.ts'

const ROOT = join(import.meta.dirname, '..')
const README = readFileSync(join(ROOT, 'packages', 'core', 'README.md'), 'utf8')

function contactSection(): string {
	const start = README.indexOf('\n## Contact form\n')
	if (start < 0) throw new Error('the README has no Contact form section')
	const end = README.indexOf('\n## ', start + 1)
	return README.slice(start, end < 0 ? undefined : end)
}

// each `ts` block of the section opens with a comment naming the demo file it quotes
function quotedBlocks(section: string): { file: string; code: string }[] {
	return [...section.matchAll(/```ts\n\/\/ (\S+)\n([\s\S]*?)```/g)].map((block) => ({
		file: block[1]!,
		code: block[2]!,
	}))
}

describe('the Contact form section of the core README', () => {
	it('quotes both Pages Function wrappers of the demo as they are, once each', () => {
		const quoted = quotedBlocks(contactSection())
		expect(quoted.map(({ file }) => file)).toEqual([
			'functions/api/contact.ts',
			'functions/api/_middleware.ts',
		])
		for (const { file, code } of quoted)
			expect(code, file).toBe(readFileSync(join(ROOT, 'demo', file), 'utf8'))
	})

	it('names exactly the public contact variables of consumer-env', () => {
		const named = new Set(contactSection().match(/\b(?:TURNSTILE|TELEGRAM)_[A-Z_]+\b/g))
		const publicContact = Object.entries(CONSUMER_ENV)
			.filter(([name, scope]) => scope === 'public' && /^(?:TURNSTILE|TELEGRAM)_/.test(name))
			.map(([name]) => name)
		expect([...named].sort()).toEqual(publicContact.sort())
	})
})
