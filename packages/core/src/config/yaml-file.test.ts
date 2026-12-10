import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { z } from 'astro/zod'
import { afterAll, describe, expect, it } from 'vitest'

import { CORE_SRC } from '../integration-parts.ts'
import { readOptionalYaml, validate } from './yaml-file.ts'

const scratch: string[] = []
afterAll(() => {
	for (const dir of scratch) rmSync(dir, { force: true, recursive: true })
})

const siteWith = (files: Record<string, string>): string => {
	const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-yaml-'))
	scratch.push(root)
	for (const [file, text] of Object.entries(files)) writeFileSync(path.join(root, file), text)
	return root
}

describe('readOptionalYaml', () => {
	it('reads a file the site has and gives undefined for one it left out', () => {
		const root = siteWith({ 'here.yaml': 'schemaVersion: 1\nitems: [a]\n', 'empty.yaml': '' })
		expect(readOptionalYaml(root, 'here.yaml')).toEqual({ schemaVersion: 1, items: ['a'] })
		expect(readOptionalYaml(root, 'missing.yaml')).toBeUndefined()
		// an empty file exists: it is null, and its schema decides
		expect(readOptionalYaml(root, 'empty.yaml')).toBeNull()
	})

	it('names the file of broken YAML and of a read error other than a missing file', () => {
		const root = siteWith({ 'broken.yaml': 'a: [1, 2\n' })
		expect(() => readOptionalYaml(root, 'broken.yaml')).toThrow(/^broken\.yaml: /)
		expect(() => readOptionalYaml(root, '.')).toThrow(/^\.: .*EISDIR/)
	})
})

describe('validate', () => {
	it('puts the file before the path of every issue', () => {
		const schema = z.object({ a: z.number(), b: z.string() }).strict()
		expect(() => validate(schema, { a: 'x', b: 1 }, 'src/x.yaml')).toThrow(
			/^src\/x\.yaml: a: .+\nsrc\/x\.yaml: b: .+$/,
		)
		expect(() => validate(schema, { a: 1, b: 'x', c: 0 }, 'src/x.yaml')).toThrow(
			'src/x.yaml: c: unrecognized key',
		)
	})
})

// the one reader of an optional site file and the one format of a schema error: a file that parses
// YAML reads a missing file through readOptionalYaml, and no file formats a safeParse error itself,
// whether from its message or from its issues, mapped or indexed
describe('YAML and schema error gate', () => {
	const sources = readdirSync(CORE_SRC, { recursive: true, encoding: 'utf8' })
		.filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
		.filter((file) => file !== path.join('config', 'yaml-file.ts'))
		.map((file) => ({ file, source: readFileSync(path.join(CORE_SRC, file), 'utf8') }))

	it('finds no ENOENT check beside a YAML parse', () => {
		const manual = sources
			.filter(({ source }) => /from 'yaml'/.test(source) && /'ENOENT'/.test(source))
			.map(({ file }) => file)
		expect(manual).toEqual([])
	})

	it('finds no message built from a safeParse error', () => {
		const manual = sources
			.filter(({ source }) =>
				[...source.matchAll(/const (\w+) = [\w.]+\.safeParse\(/g)].some(([, name]) =>
					new RegExp(
						`\\b${name}\\.error\\.(?:message\\b|issues\\s*(?:\\.map\\(|\\[))`,
					).test(source),
				),
			)
			.map(({ file }) => file)
		expect(manual).toEqual([])
	})
})
