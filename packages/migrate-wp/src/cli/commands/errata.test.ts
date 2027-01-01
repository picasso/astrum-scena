import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { type Migration, writeMigrationSite } from '../../__fixtures__/migration/site.ts'
import {
	DEFAULT_MIGRATION,
	makeTempDir,
	removeDir,
	writeSite,
} from '../../__fixtures__/wordpress/dump.ts'
import { DATA_FILE } from '../../paths.ts'
import { runCli } from '../run.ts'

let workspace: string
let root: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
})

afterEach(() => removeDir(workspace))

async function run(...args: string[]) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli([...args, '--root', root], {
		cwd: workspace,
		env: {},
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const errataPath = (migration: Migration = DEFAULT_MIGRATION) =>
	path.join(root, migration.dataDir, DATA_FILE.errata)

describe('errata:check', () => {
	it('passes a valid log', async () => {
		await writeMigrationSite(workspace, root)
		const result = await run('errata:check')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(result.out).toContain('corrections: 2')
	})

	it('fails on wrong entries and lists every problem', async () => {
		await writeMigrationSite(workspace, root)
		await writeFile(
			errataPath(),
			(await readFile(errataPath(), 'utf8'))
				.replace('kind: typo', 'kind: rewrite')
				.replace('date: 2026-09-01', 'date: 2026-13-45'),
		)
		const result = await run('errata:check')
		expect(result.code).toBe(1)
		expect(result.err).toContain('2 problem(s)')
		expect(result.err).toContain('  - corrections.0.kind:')
		expect(result.err).toContain('  - corrections.1.date:')
	})

	it('fails on a log that is not YAML', async () => {
		await writeMigrationSite(workspace, root)
		await writeFile(errataPath(), 'version: [1\n')
		const result = await run('errata:check')
		expect(result.code).toBe(1)
		expect(result.err).toContain('is not valid YAML')
	})

	it('passes without a log, naming it', async () => {
		await writeSite(root, DEFAULT_MIGRATION)
		const result = await run('errata:check')
		expect(result.err).toBe('')
		expect(result.code).toBe(0)
		expect(result.out).toContain(`${DEFAULT_MIGRATION.dataDir}/${DATA_FILE.errata}`)
	})

	it('reads under its own migration layout', async () => {
		const migration = { dataDir: 'data/wp', reportsDir: 'reports/wp' }
		await writeMigrationSite(workspace, root, migration)
		expect((await run('errata:check')).code).toBe(0)
		await writeFile(errataPath(migration), 'version: 2\ncorrections: []\n')
		expect((await run('errata:check')).code).toBe(1)
	})

	it('fails without a migration section and writes nothing', async () => {
		await writeSite(root)
		const result = await run('errata:check')
		expect(result.code).toBe(1)
		expect(result.err).toContain('`migration:`')
		expect(await readdir(root)).toEqual(['site.lock.yaml'])
	})
})
