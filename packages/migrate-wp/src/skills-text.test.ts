import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { BIN, COMMANDS, optionName } from './cli/registry.ts'

// the skills the package ships run only real commands of its bin: every `astrum-scena-migrate-wp …`
// line names a subcommand of the registry and only options of that subcommand. The core's test of its
// installed texts checks the core's commands and the forbidden names in the same files

const SKILLS = path.join(import.meta.dirname, '..', 'skills')

const skillFiles = readdirSync(SKILLS, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => path.join(entry.parentPath, entry.name))
	.sort()

const SPECS = new Map<string, { options: readonly string[] }>(
	COMMANDS.map((spec) => [spec.name, spec]),
)

// each line of the fenced blocks of a Markdown text, and each code span folded to one line
const codeOf = (text: string): string[] =>
	[...text.matchAll(/```[^\n]*\n([\s\S]*?)```|`([^`]+)`/g)].flatMap((match) =>
		match[1] === undefined ? [match[2]!.replace(/\s+/g, ' ')] : match[1].split('\n'),
	)

const commandLines = (code: string): string[] =>
	[...code.matchAll(new RegExp(`${BIN}((?: [^\\s\`]+)*)`, 'g'))].map((match) => match[1]!.trim())

function commandProblem(line: string): string | undefined {
	const [name, ...words] = line.split(' ').filter((word) => word !== '')
	if (name === undefined || name.startsWith('--') || name.includes('…')) return undefined
	const spec = SPECS.get(name)
	if (!spec) return `"${BIN} ${line}" is not a command of ${BIN}`
	const own = new Set(spec.options.map(optionName))
	const foreign = words
		.filter((word) => word.startsWith('--'))
		.find((option) => !own.has(option.split('=')[0]!))
	return foreign === undefined ? undefined : `"${BIN} ${line}": ${name} takes no ${foreign}`
}

describe('the skills of the package', () => {
	it('are found', () =>
		expect(skillFiles.map((file) => path.relative(SKILLS, file))).toContain(
			path.join('import-wp', 'SKILL.md'),
		))

	it('name only commands of the bin with their options', () => {
		const lines = skillFiles.flatMap((file) =>
			codeOf(readFileSync(file, 'utf8'))
				.flatMap(commandLines)
				.map((line) => ({ file: path.relative(SKILLS, file), line })),
		)
		expect(lines.length).toBeGreaterThan(5)
		expect(
			lines.flatMap(({ file, line }) => {
				const problem = commandProblem(line)
				return problem ? [`${file}: ${problem}`] : []
			}),
		).toEqual([])
	})

	it('catch an unknown command and an unknown option', () => {
		expect(commandProblem('import --check')).toBeUndefined()
		expect(commandProblem('--help')).toBeUndefined()
		expect(commandProblem('export')).toContain('is not a command')
		expect(commandProblem('import --write')).toContain('takes no --write')
	})
})
