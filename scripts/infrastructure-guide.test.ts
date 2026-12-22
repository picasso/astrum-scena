import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { CONSUMER_ENV } from '../packages/core/src/consumer-env.ts'

const ROOT = join(import.meta.dirname, '..')
const DOCS = join(ROOT, 'packages', 'core', 'docs')
const GUIDE = readFileSync(join(DOCS, 'infrastructure.md'), 'utf8')
const TOOLING = readFileSync(join(DOCS, 'tooling.md'), 'utf8')

const SITE_SECRETS = Object.keys(
	(
		parse(readFileSync(join(ROOT, '.github', 'workflows', 'site.yml'), 'utf8')) as {
			on: { workflow_call: { secrets?: Record<string, unknown> } }
		}
	).on.workflow_call.secrets ?? {},
).sort()
const PUBLIC_ENV = Object.entries(CONSUMER_ENV)
	.filter(([, { scope }]) => scope === 'public')
	.map(([name]) => name)
	.sort()
const PUBLIC_ENV_LINE = 'PUBLIC_TURNSTILE_SITE_KEY=${{ vars.PUBLIC_TURNSTILE_SITE_KEY }}'

// the text of a `## ` section of a markdown file, up to the next one
function section(markdown: string, heading: string): string {
	const start = markdown.indexOf(`\n## ${heading}\n`)
	expect(start, heading).toBeGreaterThanOrEqual(0)
	const end = markdown.indexOf('\n## ', start + 1)
	return markdown.slice(start, end === -1 ? undefined : end)
}

function missingFromValues(names: string[]): string[] {
	const values = section(GUIDE, 'Where each value lives')
	return names.filter((name) => !values.includes(`\`${name}\``))
}

type CiJob = { with?: Record<string, unknown>; secrets?: Record<string, unknown> }

type CiWorkflow = { name?: string; jobs: Record<string, CiJob> }

// the example of the site's own workflow, the one yaml block of the text that opens with its path
function exampleWorkflow(markdown: string): CiWorkflow {
	const blocks = [
		...markdown.matchAll(/```yaml\n# \.github\/workflows\/ci\.yml\b.*\n([\s\S]*?)```/g),
	]
	expect(blocks).toHaveLength(1)
	return parse(blocks[0]![1]!) as CiWorkflow
}

function onlyJob({ jobs }: CiWorkflow): CiJob {
	const all = Object.values(jobs)
	expect(all).toHaveLength(1)
	return all[0]!
}

const EXAMPLES = {
	'infrastructure.md': () => exampleWorkflow(GUIDE),
	'tooling.md ## CI': () => exampleWorkflow(section(TOOLING, 'CI')),
}

describe('the site infrastructure guide of the core', () => {
	it('reads a non-empty list of site.yml secrets and public variables', () => {
		expect(SITE_SECRETS.length).toBeGreaterThan(0)
		expect(PUBLIC_ENV.length).toBeGreaterThan(0)
	})

	it('names every secret of the site workflow in its table of values', () => {
		expect(missingFromValues(SITE_SECRETS)).toEqual([])
	})

	it('names every public environment variable of the core in its table of values', () => {
		expect(missingFromValues(PUBLIC_ENV)).toEqual([])
	})

	it.each(Object.entries(EXAMPLES))(
		'%s: the example ci.yml is named CI, which its checks are listed under',
		(_, example) => {
			const workflow = example()
			expect(onlyJob(workflow).secrets).toBeDefined()
			expect(workflow.name).toBe('CI')
		},
	)

	it.each(Object.entries(EXAMPLES))(
		'%s: the example ci.yml passes each secret of the site workflow under its own name',
		(_, example) => {
			expect(onlyJob(example()).secrets).toEqual(
				Object.fromEntries(SITE_SECRETS.map((name) => [name, `\${{ secrets.${name} }}`])),
			)
		},
	)

	it.each(Object.entries(EXAMPLES))(
		'%s: the example ci.yml passes the Turnstile site key in public-env',
		(_, example) => {
			const lines = String(onlyJob(example()).with?.['public-env'] ?? '')
				.split('\n')
				.map((line) => line.trim())
			expect(lines).toContain(PUBLIC_ENV_LINE)
		},
	)
})
