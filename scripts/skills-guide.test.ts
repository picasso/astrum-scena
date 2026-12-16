import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { BIN, COMMANDS } from '../packages/core/src/cli/registry.ts'
import {
	BIN as MIGRATE_WP_BIN,
	COMMANDS as MIGRATE_WP_COMMANDS,
} from '../packages/migrate-wp/src/cli/registry.ts'

const CORE = join(import.meta.dirname, '..', 'packages', 'core')
const SKILLS = join(CORE, 'skills')
// the migration package installs its skills beside the core's, and the core's guide describes them
const MIGRATE_WP_SKILLS = join(import.meta.dirname, '..', 'packages', 'migrate-wp', 'skills')
const GUIDE = readFileSync(join(CORE, 'docs', 'skills.md'), 'utf8')

const PARTS = [
	'**Purpose.**',
	'**When to run.**',
	'**Where it stops for the owner.**',
	'**Commands.**',
]

// a bin and its commands, longest first, so `check content` wins over `check`; the guide and the
// sets below name a command of the core bare and one of another bin after its bin
type Bin = { bin: string; names: readonly string[]; qualified: boolean }

const byLength = (names: readonly string[]): string[] =>
	[...names].sort((a, b) => b.length - a.length)

const BINS: readonly Bin[] = [
	{ bin: BIN, names: byLength(COMMANDS.map(({ name }) => name)), qualified: false },
	{
		bin: MIGRATE_WP_BIN,
		names: byLength(MIGRATE_WP_COMMANDS.map(({ name }) => name)),
		qualified: true,
	},
]

// a shipped skill is a directory with SKILL.md; its text is every file install copies from it
function shippedSkills(dir: string): Map<string, string> {
	const skills = new Map<string, string>()
	for (const name of readdirSync(dir).sort()) {
		if (!existsSync(join(dir, name, 'SKILL.md'))) continue
		const files = readdirSync(join(dir, name), { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => join(entry.parentPath, entry.name))
			.sort()
		skills.set(name, files.map((file) => readFileSync(file, 'utf8')).join('\n'))
	}
	return skills
}

// the registry commands a text calls: `<bin> <name>` not continued into a longer name
function calledCommands(text: string, bins: readonly Bin[] = BINS): string[] {
	const folded = text.replace(/\s+/g, ' ')
	const called = new Set<string>()
	for (const { bin, names, qualified } of bins)
		for (const match of folded.matchAll(new RegExp(`(?<![\\w-])${bin} `, 'g'))) {
			const rest = folded.slice(match.index + match[0].length)
			const name = names.find(
				(candidate) =>
					rest.startsWith(candidate) && !/^[\w-]/.test(rest.slice(candidate.length)),
			)
			if (name) called.add(qualified ? `${bin} ${name}` : name)
		}
	return [...called].sort()
}

// the `## /<name>` sections of the guide, each up to the next `## ` heading, and the names whose
// heading repeats
function guideSections(markdown: string): { sections: Map<string, string>; duplicates: string[] } {
	const sections = new Map<string, string>()
	const duplicates: string[] = []
	const headings = [...markdown.matchAll(/^## (.*)$/gm)]
	headings.forEach((heading, index) => {
		const skill = /^\/([\w-]+)$/.exec(heading[1]!)
		if (!skill) return
		if (sections.has(skill[1]!)) duplicates.push(skill[1]!)
		else sections.set(skill[1]!, markdown.slice(heading.index, headings[index + 1]?.index))
	})
	return { sections, duplicates }
}

function listedCommands(section: string): string[] {
	const list = section.slice(section.indexOf(`\n${PARTS.at(-1)}`))
	const forms = BINS.map(({ bin, qualified }) => (qualified ? `(${bin} .+)` : `${bin} (.+)`))
	return [...list.matchAll(new RegExp(`^- \`(?:${forms.join('|')})\`$`, 'gm'))]
		.map((line) => line.slice(1).find((group) => group !== undefined)!)
		.sort()
}

function guideProblems(skills: Map<string, string>, guide: string): string[] {
	if (skills.size === 0) return ['no shipped skill found']
	const { sections, duplicates } = guideSections(guide)
	const problems = duplicates.map(
		(name) => `${name}: the guide has more than one section ## /${name}`,
	)
	for (const name of skills.keys())
		if (!sections.has(name)) problems.push(`${name}: the guide has no section ## /${name}`)
	for (const name of sections.keys())
		if (!skills.has(name))
			problems.push(`${name}: the guide describes a skill no package ships`)
	for (const [name, section] of sections) {
		const text = skills.get(name)
		if (text === undefined) continue
		const offsets = PARTS.map((part) => section.indexOf(`\n${part}`))
		const missing = PARTS.filter((_, index) => offsets[index] === -1)
		for (const part of missing) problems.push(`${name}: the section has no part ${part}`)
		if (missing.length === 0 && offsets.some((offset, index) => offset < offsets[index - 1]!))
			problems.push(`${name}: the parts are not in the order ${PARTS.join(', ')}`)
		if (missing.length > 0) continue
		const listed = listedCommands(section)
		const called = calledCommands(text)
		if (listed.join('\n') !== called.join('\n'))
			problems.push(
				`${name}: the guide lists [${listed.join(', ')}] but the skill calls [${called.join(', ')}]`,
			)
	}
	return problems
}

const section = (name: string, commands: readonly string[], parts = PARTS): string =>
	[
		`## /${name}`,
		'',
		...parts.flatMap((part) =>
			part === PARTS.at(-1)
				? [part, '', ...commands.map((command) => `- \`${BIN} ${command}\``), '']
				: [`${part} Text.`, ''],
		),
	].join('\n')

const skill = (...commands: string[]): string =>
	commands.map((command) => `Run \`pnpm exec ${BIN} ${command}\`.`).join('\n')

describe('the content skills guide of the core', () => {
	const skills = new Map([...shippedSkills(SKILLS), ...shippedSkills(MIGRATE_WP_SKILLS)])

	it('reads the skills of the migration package', () =>
		expect([...shippedSkills(MIGRATE_WP_SKILLS).keys()]).toEqual(['import-wp']))

	it('reads a non-empty set of shipped skills', () => expect(skills.size).toBeGreaterThan(0))

	it('describes every shipped skill with its parts and the commands it calls', () =>
		expect(guideProblems(skills, GUIDE)).toEqual([]))
})

describe('guideProblems', () => {
	const complete = new Map([['validate', skill('check content')]])

	it('passes a guide that describes every skill with its commands', () =>
		expect(guideProblems(complete, section('validate', ['check content']))).toEqual([]))

	it('fails on an empty set of skills', () =>
		expect(guideProblems(new Map(), section('validate', []))).toEqual([
			'no shipped skill found',
		]))

	it('names a skill without a section', () =>
		expect(
			guideProblems(
				new Map([...complete, ['x', skill()]]),
				section('validate', ['check content']),
			),
		).toEqual(['x: the guide has no section ## /x']))

	it('names a skill whose section repeats', () =>
		expect(
			guideProblems(
				complete,
				`${section('validate', ['check content'], PARTS.slice(1))}\n${section('validate', ['check content'])}`,
			),
		).toEqual([
			'validate: the guide has more than one section ## /validate',
			'validate: the section has no part **Purpose.**',
		]))

	it('names a section without a skill', () =>
		expect(
			guideProblems(
				complete,
				`${section('validate', ['check content'])}\n${section('x', [])}`,
			),
		).toEqual(['x: the guide describes a skill no package ships']))

	it('names the skill and a missing part', () =>
		expect(
			guideProblems(
				complete,
				section(
					'validate',
					['check content'],
					PARTS.filter((part) => part !== '**When to run.**'),
				),
			),
		).toEqual(['validate: the section has no part **When to run.**']))

	it('fails on parts out of order', () =>
		expect(
			guideProblems(
				complete,
				section('validate', ['check content'], [PARTS[1]!, PARTS[0]!, ...PARTS.slice(2)]),
			),
		).toEqual([`validate: the parts are not in the order ${PARTS.join(', ')}`]))

	it('shows both sets when a called command is not listed', () =>
		expect(
			guideProblems(
				new Map([['validate', skill('check content', 'images sync --release <id>')]]),
				section('validate', ['check content']),
			),
		).toEqual([
			'validate: the guide lists [check content] but the skill calls [check content, images sync]',
		]))

	it('shows both sets when a listed command is not called', () =>
		expect(
			guideProblems(complete, section('validate', ['check content', 'images sync'])),
		).toEqual([
			'validate: the guide lists [check content, images sync] but the skill calls [check content]',
		]))
})

describe('shippedSkills', () => {
	it('reads the commands of every file of a skill, whatever its name', () => {
		const dir = mkdtempSync(join(tmpdir(), 'skills-guide-'))
		mkdirSync(join(dir, 'x', 'agents', 'notes.md'), { recursive: true })
		mkdirSync(join(dir, 'shared'))
		writeFileSync(join(dir, 'x', 'SKILL.md'), skill('check content'))
		writeFileSync(join(dir, 'x', 'agents', 'run.sh'), `${BIN} images sync --release r\n`)
		writeFileSync(join(dir, 'shared', 'safety.md'), skill('check'))
		const skills = shippedSkills(dir)
		rmSync(dir, { recursive: true, force: true })
		expect([...skills.keys()]).toEqual(['x'])
		expect(calledCommands(skills.get('x')!)).toEqual(['check content', 'images sync'])
	})
})

describe('calledCommands', () => {
	it('takes the longest registry name and the bare one only when nothing continues it', () =>
		expect(
			calledCommands('`astrum-scena check content` and `pnpm exec astrum-scena check`'),
		).toEqual(['check', 'check content']))

	it('reads a command broken over two lines', () =>
		expect(calledCommands('run `astrum-scena\ncontent factcheck review`')).toEqual([
			'content factcheck review',
		]))

	it('names a command of another bin after its bin', () =>
		expect(
			calledCommands(
				`\`${MIGRATE_WP_BIN} import --check\` then \`astrum-scena check content\``,
			),
		).toEqual([`${MIGRATE_WP_BIN} import`, 'check content']))

	it('ignores names that are not commands of the registry', () =>
		expect(
			calledCommands('astrum-scena-shared and astrum-scena content and astrum-scena checks'),
		).toEqual([]))
})
