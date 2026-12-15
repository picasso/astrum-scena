import { execFile } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { parse, stringify } from 'yaml'

import { type ParsedTables, parseSqlStream } from '../../wordpress/mysql-dump.ts'

// the synthetic WordPress dump of the tests: `mysql.sql` as the SQL zip holds it and `export.xml`, its
// WXR. Every name, slug and ID in it is made up

const execFileAsync = promisify(execFile)

export const DUMP_DIR = import.meta.dirname
export const SQL_PATH = path.join(DUMP_DIR, 'mysql.sql')
export const WXR_PATH = path.join(DUMP_DIR, 'export.xml')

// the lock of the demo, the synthetic site the tests run against
const DEMO_LOCK = path.resolve(DUMP_DIR, '../../../../../demo/site.lock.yaml')
export const SITE_LOCK = 'site.lock.yaml'

// what resolve writes for `migration: {}`; joined, so the stale-strings test can ban the literal paths
// the package must take from the site config
export const DEFAULT_MIGRATION = {
	dataDir: path.posix.join('migration', 'data'),
	reportsDir: path.posix.join('docs', 'migration'),
}

export const parseDumpTables = (): Promise<ParsedTables> =>
	parseSqlStream(createReadStream(SQL_PATH))

// the synthetic dump with its tables renamed to another prefix; meta keys such as `_wp_attached_file`
// keep theirs, since only backquoted table names change
export async function prefixedDump(prefix: string): Promise<string> {
	return (await readFile(SQL_PATH, 'utf8')).replaceAll('`wp_', `\`${prefix}`)
}

export const makeTempDir = (): Promise<string> =>
	mkdtemp(path.join(os.tmpdir(), 'migrate-wp-test-'))

export const removeDir = (directory: string): Promise<void> =>
	rm(directory, { recursive: true, force: true })

// the SQL zip of a WordPress host: the dump at `wp-content/mysql.sql`, the synthetic one unless
// another text is given
export async function zipDump(directory: string, sql?: string): Promise<string> {
	const stage = path.join(directory, 'zip-stage')
	const target = path.join(stage, 'wp-content', 'mysql.sql')
	await mkdir(path.dirname(target), { recursive: true })
	if (sql === undefined) await copyFile(SQL_PATH, target)
	else await writeFile(target, sql, 'utf8')
	const zip = path.join(directory, 'wordpress.zip')
	await execFileAsync('zip', ['-q', '-r', zip, 'wp-content'], { cwd: stage })
	await rm(stage, { recursive: true })
	return zip
}

// a site root whose lock is the demo's, with the given `migration` section or none
export async function writeSite(
	root: string,
	migration?: { dataDir: string; reportsDir: string },
): Promise<void> {
	const lock = parse(await readFile(DEMO_LOCK, 'utf8')) as { site: Record<string, unknown> }
	delete lock.site.migration
	if (migration) lock.site.migration = migration
	await mkdir(root, { recursive: true })
	await writeFile(path.join(root, SITE_LOCK), stringify(lock), 'utf8')
}
