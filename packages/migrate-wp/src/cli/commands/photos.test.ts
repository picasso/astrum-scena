import { mkdir, readFile, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { writeMigrationSite } from '../../__fixtures__/migration/site.ts'
import { DEFAULT_MIGRATION, makeTempDir, removeDir } from '../../__fixtures__/wordpress/dump.ts'
import { CORPUS_FILE } from '../../legacy-corpus.ts'
import { DATA_FILE, migrationPaths } from '../../paths.ts'
import { runCli } from '../run.ts'

// the synthetic contract imports the photos 1101, 1102, 1106 and 1107

let workspace: string
let root: string
let copies: string

beforeEach(async () => {
	workspace = await makeTempDir()
	root = path.join(workspace, 'site')
	copies = path.join(workspace, 'copies')
	await writeMigrationSite(workspace, root)
	await rm(registryPath())
	for (const file of ['2020/05/harbor-01.jpg', '2020/05/harbor-02.jpg', '2020/07/salt-01.jpg'])
		await addCopy(file)
})

afterEach(() => removeDir(workspace))

const registryPath = () => path.join(root, 'data/images/masters.jsonl')
const readRegistry = () => readFile(registryPath(), 'utf8')

async function addCopy(file: string): Promise<void> {
	await mkdir(path.dirname(path.join(copies, file)), { recursive: true })
	await writeFile(path.join(copies, file), file)
}

async function run(args: string[] = ['--fallback', 'copies'], env: Record<string, string> = {}) {
	const out: string[] = []
	const err: string[] = []
	const code = await runCli(['photos:list', '--root', root, ...args], {
		cwd: workspace,
		env,
		out: (line) => out.push(line),
		err: (line) => err.push(line),
	})
	return { code, out: out.join('\n'), err: err.join('\n') }
}

const openRow = (id: number, fallback?: string) =>
	JSON.stringify({
		legacyId: `wp:attachment:${id}`,
		masterFilename: null,
		masterSha256: null,
		status: 'open',
		...(fallback ? { fallback } : {}),
	})

describe('photos:list', () => {
	it('adds the imported photos of the corpus and names the one without a copy', async () => {
		const result = await run()
		expect(result.code).toBe(0)
		expect(result.out).toContain('rows added: 4, already there: 0')
		expect(await readRegistry()).toBe(
			`${[
				'{"schemaVersion":1}',
				openRow(1101, '2020/05/harbor-01.jpg'),
				openRow(1102, '2020/05/harbor-02.jpg'),
				openRow(1106, '2020/07/salt-01.jpg'),
				openRow(1107),
			].join('\n')}\n`,
		)
		expect(result.err).toContain('photos:list WARN')
		expect(result.err).toContain('delete the row from data/images/masters.jsonl')
		expect(result.err).toContain(
			'wp:attachment:1107: "2020/07/salt-02.jpg" is not in the directory of the fallback copies',
		)
		expect(result.err).not.toContain('1106')
	})

	it('leaves a row that is there as it is, and the file alone with nothing to add', async () => {
		const own =
			'{"status":"excluded", "legacyId":"wp:attachment:1102","masterFilename":null,"masterSha256":null,"note":"kept"}'
		await writeFile(registryPath(), `{"schemaVersion":1}\n${own}\n`)
		expect((await run()).out).toContain('rows added: 3, already there: 1')
		const listed = await readRegistry()
		expect(listed.split('\n').slice(0, 3)).toEqual([
			'{"schemaVersion":1}',
			own,
			openRow(1101, '2020/05/harbor-01.jpg'),
		])

		// a copy that came later does not change its row either
		await addCopy('2020/07/salt-02.jpg')
		const old = new Date('2020-01-01T00:00:00Z')
		await utimes(registryPath(), old, old)
		const again = await run()
		expect(again).toMatchObject({ code: 0, err: '' })
		expect(again.out).toContain('rows added: 0, already there: 4')
		expect(await readRegistry()).toBe(listed)
		expect((await stat(registryPath())).mtime).toEqual(old)
	})

	it('names a photo without a file and one whose path the registry does not take', async () => {
		const file = path.join(migrationPaths(root).normalized, CORPUS_FILE.photos)
		const rows = (await readFile(file, 'utf8')).replace(
			'"file":"2020/05/harbor-01.jpg"',
			'"file":"../harbor-01.jpg"',
		)
		await writeFile(file, rows.replace('"file":"2020/05/harbor-02.jpg"', '"file":null'))
		const result = await run()
		expect(result.code).toBe(0)
		expect(result.err).toContain(
			'wp:attachment:1101: "../harbor-01.jpg" is not a path the registry takes',
		)
		expect(result.err).toContain('wp:attachment:1102: the corpus names no file')
		expect(await readRegistry()).toContain(openRow(1101))
	})

	it('needs the directory of the copies, from the option, the environment or .env', async () => {
		const missing = await run([])
		expect(missing.code).toBe(1)
		expect(missing.err).toContain('IMAGES_FALLBACK_ROOT=<directory of the fallback copies>')
		const wrong = await run(['--fallback', 'no-such-directory'])
		expect(wrong.code).toBe(1)
		expect(wrong.err).toContain('IMAGES_FALLBACK_ROOT=')
		await expect(readRegistry()).rejects.toThrow('ENOENT')

		expect((await run([], { IMAGES_FALLBACK_ROOT: copies })).out).toContain('rows added: 4')
		await rm(registryPath())
		await writeFile(path.join(root, '.env'), `IMAGES_FALLBACK_ROOT=${copies}\n`)
		expect((await run([])).out).toContain('rows added: 4')
	})

	it('writes nothing when a copy is there and cannot be read', async () => {
		await symlink('salt-02.jpg', path.join(copies, '2020/07/salt-02.jpg'))
		const result = await run()
		expect(result.code).toBe(1)
		await expect(readRegistry()).rejects.toThrow('ENOENT')
	})

	it('names the decision contract that does not parse', async () => {
		await writeFile(
			path.join(root, DEFAULT_MIGRATION.dataDir, DATA_FILE.decisions),
			'version: 2\n',
		)
		const result = await run()
		expect(result.code).toBe(1)
		expect(result.err).toContain(`${DATA_FILE.decisions}) does not parse`)
	})
})
