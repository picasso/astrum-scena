import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// the steps of the extension procedure: the `### <n>. <title>` headings of its section in
// CONTRIBUTING.md, and the top-level `- [ ] <title>` items of the pull request template
const PROCEDURE = 'The extension procedure'

function procedureSteps(contributing: string): string[] {
	const start = contributing.indexOf(`\n## ${PROCEDURE}\n`)
	if (start === -1) throw new Error(`CONTRIBUTING.md has no "## ${PROCEDURE}" section`)
	const end = contributing.indexOf('\n## ', start + 1)
	const steps = [
		...contributing.slice(start, end === -1 ? undefined : end).matchAll(/^### (\d+)\. (.+)$/gm),
	]
	steps.forEach(([heading, number], index) => {
		if (Number(number) !== index + 1)
			throw new Error(`CONTRIBUTING.md: "${heading}" is not step ${index + 1}`)
	})
	return steps.map(([, , title]) => title!)
}

const checklist = (template: string): string[] =>
	[...template.matchAll(/^- \[ \] (.+)$/gm)].map(([, title]) => title!)

// each step on one side only, then the first step out of order
function stepMismatches(contributing: string, template: string): string[] {
	const steps = procedureSteps(contributing)
	const items = checklist(template)
	const problems = [
		...steps
			.filter((step) => !items.includes(step))
			.map((step) => `step "${step}" of CONTRIBUTING.md is not in the template`),
		...items
			.filter((item) => !steps.includes(item))
			.map((item) => `item "${item}" of the template is not a step of CONTRIBUTING.md`),
	]
	if (problems.length > 0) return problems
	if (items.length !== steps.length)
		return [
			`the template has ${items.length} items for the ${steps.length} steps of CONTRIBUTING.md`,
		]
	const moved = steps.findIndex((step, index) => items[index] !== step)
	return moved === -1
		? []
		: [`step "${steps[moved]}" is step ${moved + 1} in CONTRIBUTING.md but not in the template`]
}

const CONTRIBUTING = readFileSync('CONTRIBUTING.md', 'utf8')
const TEMPLATE = readFileSync('.github/PULL_REQUEST_TEMPLATE.md', 'utf8')

describe('the extension procedure', () => {
	it('has the same steps, in the same order, in CONTRIBUTING.md and the pull request template', () => {
		expect(procedureSteps(CONTRIBUTING).length).toBeGreaterThan(0)
		expect(stepMismatches(CONTRIBUTING, TEMPLATE)).toEqual([])
	})

	it('names a step missing from either side', () => {
		const step = procedureSteps(CONTRIBUTING)[1]!
		expect(stepMismatches(CONTRIBUTING, TEMPLATE.replace(`- [ ] ${step}\n`, ''))).toEqual([
			`step "${step}" of CONTRIBUTING.md is not in the template`,
		])
		expect(stepMismatches(CONTRIBUTING, `${TEMPLATE}- [ ] Celebrate\n`)).toEqual([
			'item "Celebrate" of the template is not a step of CONTRIBUTING.md',
		])
	})

	it('fails a duplicated item', () => {
		const steps = procedureSteps(CONTRIBUTING)
		expect(stepMismatches(CONTRIBUTING, `${TEMPLATE}- [ ] ${steps.at(-1)}\n`)).toEqual([
			`the template has ${steps.length + 1} items for the ${steps.length} steps of CONTRIBUTING.md`,
		])
	})

	it('names a step out of order', () => {
		const [first, second] = procedureSteps(CONTRIBUTING)
		const swapped = TEMPLATE.replace(
			`- [ ] ${first}\n- [ ] ${second}\n`,
			`- [ ] ${second}\n- [ ] ${first}\n`,
		)
		expect(stepMismatches(CONTRIBUTING, swapped)).toEqual([
			`step "${first}" is step 1 in CONTRIBUTING.md but not in the template`,
		])
	})

	it('fails a step number out of sequence', () => {
		expect(() => procedureSteps(CONTRIBUTING.replace('### 2. ', '### 3. '))).toThrow(
			'is not step 2',
		)
	})
})
