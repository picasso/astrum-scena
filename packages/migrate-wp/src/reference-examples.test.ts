import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { contentDecisionsSchemaFor } from './decisions.ts'
import { errataSchemaFor } from './errata.ts'
import { albumEditorialSchema, photoEditorialSchema } from './full-mapping.ts'
import { DATA_FILE } from './paths.ts'
import { publicationInputSchemaFor } from './publication-input.ts'
import { sourceConfigSchema } from './source-config-schema.ts'
import { taxonomyAliasesSchema } from './taxonomy-aliases.ts'
import { translationsSchemaFor } from './translations.ts'

// the reference describes every migration data file in a section of its own, and the yaml example of
// each input file must pass that file's schema, so a changed schema cannot leave a stale example

const REFERENCE = readFileSync(path.resolve(import.meta.dirname, '../docs/reference.md'), 'utf8')

const LOCALES = ['ru', 'en'] as const
const SITE = { locales: LOCALES, referenceLocale: 'ru' } as const

type Parser = { safeParse(value: unknown): { success: boolean; error?: { message: string } } }

// the files the owner writes, by their `DATA_FILE` key; the others are written by the import
const INPUT_SCHEMAS: Partial<Record<keyof typeof DATA_FILE, Parser>> = {
	albumEditorial: albumEditorialSchema,
	decisions: contentDecisionsSchemaFor(LOCALES),
	errata: errataSchemaFor('ru'),
	photoEditorial: photoEditorialSchema,
	publicationInput: publicationInputSchemaFor(LOCALES),
	source: sourceConfigSchema,
	taxonomyAliases: taxonomyAliasesSchema,
	translations: translationsSchemaFor(SITE),
}

const GENERATED = [
	'importReport',
	'ownership',
] as const satisfies readonly (keyof typeof DATA_FILE)[]

type Section = { heading: string; body: string }

// the section of a file: from the first heading that names it in backticks to the next heading
function sectionOf(file: string): Section | undefined {
	const lines = REFERENCE.split('\n')
	const start = lines.findIndex((line) => /^#{2,3} /.test(line) && line.includes(`\`${file}\``))
	if (start === -1) return undefined
	const end = lines.findIndex((line, index) => index > start && /^#{2,3} /.test(line))
	return {
		heading: lines[start]!,
		body: lines.slice(start + 1, end === -1 ? undefined : end).join('\n'),
	}
}

// the object shape of a schema, looking through the wrappers a transform or pipe adds
function shapeOf(schema: unknown): Record<string, unknown> {
	let current = schema as { shape?: Record<string, unknown>; def?: Record<string, unknown> }
	for (let depth = 0; depth < 5 && current; depth += 1) {
		if (current.shape) return current.shape
		current = (current.def?.innerType ?? current.def?.in) as typeof current
	}
	return {}
}

function firstYamlExample(section: Section): string | undefined {
	return /```yaml\n([\s\S]*?)\n```/.exec(section.body)?.[1]
}

describe('migrate-wp reference', () => {
	const keys = Object.keys(DATA_FILE) as (keyof typeof DATA_FILE)[]

	it.each(keys)('has a section for the %s file', (key) => {
		const file = DATA_FILE[key]
		expect(
			sectionOf(file),
			`the reference has no section for ${file} (DATA_FILE.${key})`,
		).toBeDefined()
	})

	it('classes every data file as an input with a schema or as written by the import', () => {
		const known = new Set<string>([...Object.keys(INPUT_SCHEMAS), ...GENERATED])
		expect(keys.filter((key) => !known.has(key))).toEqual([])
	})

	const inputs = Object.keys(INPUT_SCHEMAS) as (keyof typeof DATA_FILE)[]

	it.each(inputs)('has a yaml example of %s that passes its schema', (key) => {
		const file = DATA_FILE[key]
		const section = sectionOf(file)
		const example = section && firstYamlExample(section)
		expect(example, `the reference section of ${file} has no yaml example`).toBeDefined()
		const result = INPUT_SCHEMAS[key]!.safeParse(parse(example!))
		expect(result.success, `the reference example of ${file}: ${result.error?.message}`).toBe(
			true,
		)
	})

	it.each(inputs)('names every top-level key of the %s schema in its section', (key) => {
		const file = DATA_FILE[key]
		const section = sectionOf(file)
		const shape = shapeOf(INPUT_SCHEMAS[key])
		expect(Object.keys(shape).length, `no object shape found for ${file}`).toBeGreaterThan(0)
		const unnamed = Object.keys(shape).filter((name) => !section?.body.includes(`\`${name}`))
		expect(unnamed, `the reference section of ${file} does not name these keys`).toEqual([])
	})

	it('checks at least seven examples', () => {
		const parsed = inputs.filter((key) => {
			const section = sectionOf(DATA_FILE[key])
			return section !== undefined && firstYamlExample(section) !== undefined
		})
		expect(parsed.length).toBeGreaterThanOrEqual(7)
	})
})
