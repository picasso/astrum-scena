import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, it } from 'vitest'
import { parse } from 'yaml'

import { writeSiteFiles } from '../../config/__fixtures__/site-files.ts'
import { CORE_ROOT } from '../../core-root.ts'
import { runAstrumScena } from '../__fixtures__/index.ts'
import { hasEmail } from './check-migration-data.ts'

const SITE = parse(readFileSync(path.join(CORE_ROOT, '../../demo/site.yaml'), 'utf8')) as Record<
	string,
	unknown
>
const PHASE = { dataDir: 'migration/data', reportsDir: 'docs/migration' }
const ADDRESS = 'someone@mail.example'

let root: string

beforeEach(() => {
	root = mkdtempSync(path.join(os.tmpdir(), 'migration-data-'))
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const write = (file: string, content: string | Buffer) => {
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
	writeFileSync(path.join(root, file), content)
}

const check = (migration?: object) => {
	writeSiteFiles(root, { ...SITE, ...(migration ? { migration } : {}) })
	return runAstrumScena(root, ['check', 'migration-data'])
}

it('names the file and the line of an address in the data and the reports, not the address', async () => {
	write('migration/data/legacy/normalized/articles.jsonl', `{}\n{"content":"to ${ADDRESS}."}\n`)
	write('docs/migration/report.md', `[write](mailto:someone%40mail.example)\n`)
	const result = await check(PHASE)
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('  - migration/data/legacy/normalized/articles.jsonl:2\n')
	expect(result.stderr).toContain('  - docs/migration/report.md:1\n')
	expect(result.stderr).not.toContain('someone')
	expect(result.stderr).not.toContain('mail.example')
})

it('finds an address in a path and prints the path without it', async () => {
	write(`migration/data/${ADDRESS}/notes.txt`, `to ${ADDRESS}\n`)
	write('docs/migration/from-someone@mail.example.json', '{}\n')
	write('docs/migration/someone@mail.com', Buffer.from('\0'))
	const result = await check(PHASE)
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('  - migration/data/<address>/notes.txt (its path)\n')
	expect(result.stderr).toContain('  - migration/data/<address>/notes.txt:1')
	expect(result.stderr).toContain('  - docs/migration/<address>.json (its path)\n')
	expect(result.stderr).toContain('  - docs/migration/<address> (its path)\n')
	expect(result.stderr).not.toContain('someone')
	expect(result.stderr).not.toContain('mail.')
})

it('passes data without an address, directories not made yet and a binary file', async () => {
	expect((await check(PHASE)).stdout).toContain('check migration-data OK (0 files')
	write('migration/data/notes.md', 'photo@2x.png, @someone, astro@7.1.0 and a @ b\n')
	write('migration/data/preview.jpg', Buffer.from(`\0${ADDRESS}`))
	const result = await check(PHASE)
	expect(result.stderr).toBe('')
	expect(result.stdout).toContain('check migration-data OK (2 files')
})

it('passes a closed phase and a site without a migration', async () => {
	write('migration/data/notes.md', ADDRESS)
	expect((await check({ ...PHASE, closed: true })).status).toBe(0)
	expect((await check()).status).toBe(0)
})

it('finds each spelling of the at sign and an address in a language of its own', () => {
	for (const text of [
		ADDRESS,
		'a%40b.example',
		'a&#64;b.example',
		'a&commat;b.example',
		'имя@почта.рф',
		'someone@mail.md',
	])
		expect(hasEmail(text), text).toBe(true)
	for (const text of ['icon@2x.webp', 'https://mail.example/@name', 'a@b', '@media.screen'])
		expect(hasEmail(text), text).toBe(false)
})
