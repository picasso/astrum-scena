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
// the migration source config of the dump
export const SOURCE_PATH = path.join(DUMP_DIR, 'source.yaml')
export const SOURCE_FILE = 'source.yaml'

// the locales of a synthetic site: the dump's two, shaped like the first migrated site with `ru` as the
// reference locale, or one of them alone for a monolingual WordPress source
export type SiteLanguagesVariant = 'bilingual' | 'en' | 'ru'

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

// the dump as a WordPress site of one language holds it: every qTranslate field becomes the text of
// that language (or of its first block when the field has none), and Gutenberg blocks become paragraphs
export function monolingualSql(sql: string, locale: 'en' | 'ru'): string {
	return sql
		.replace(/(?:\[:[a-z]{2}\][^[]*)+\[:\]/g, (field) => {
			const blocks = [...field.matchAll(/\[:([a-z]{2})\]([^[]*)/g)]
			const own = blocks.find((block) => block[1] === locale) ?? blocks[0]
			return own?.[2] ?? ''
		})
		.replaceAll('[,]', '\\n\\n')
}

export async function monolingualDump(locale: 'en' | 'ru'): Promise<string> {
	return monolingualSql(await readFile(SQL_PATH, 'utf8'), locale)
}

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

// a localized value of the demo (a map of exactly `en` and `ru`) cut down to one locale, anywhere in a
// parsed YAML document; the lock's locale catalog keeps `en`, the language of the service copy
export function singleLocale(value: unknown, locale: 'en' | 'ru'): unknown {
	if (Array.isArray(value)) return value.map((item) => singleLocale(item, locale))
	if (value === null || typeof value !== 'object') return value
	const entries = Object.entries(value)
	const keys = entries.map(([key]) => key).sort()
	if (keys.join() === 'en,ru')
		return { [locale]: singleLocale((value as Record<string, unknown>)[locale], locale) }
	return Object.fromEntries(
		entries.map(([key, item]) => [
			key,
			key === 'catalog'
				? Object.fromEntries(
						Object.entries(item as object).filter(
							([code]) => code === locale || code === 'en',
						),
					)
				: singleLocale(item, locale),
		]),
	)
}

export type SiteOptions = {
	languages?: SiteLanguagesVariant
	// the text of the migration source config; the dump's by default, adapted to the languages
	source?: string
}

export async function sourceText(languages: SiteLanguagesVariant = 'bilingual'): Promise<string> {
	const text = await readFile(SOURCE_PATH, 'utf8')
	return languages === 'bilingual'
		? text
		: text.replace('adapter: qtranslate', 'adapter: monolingual')
}

// a site root whose lock is the demo's, with the given `migration` section or none; a site with the
// section gets the migration source config in its data directory
export async function writeSite(
	root: string,
	migration?: { dataDir: string; reportsDir: string },
	{ languages = 'bilingual', source }: SiteOptions = {},
): Promise<void> {
	const demo = parse(await readFile(DEMO_LOCK, 'utf8')) as unknown
	const lock = (languages === 'bilingual' ? demo : singleLocale(demo, languages)) as {
		site: { content: { locales: string[]; referenceLocale: string } } & Record<string, unknown>
	}
	if (languages === 'bilingual') lock.site.content.referenceLocale = 'ru'
	else
		lock.site.content = {
			...lock.site.content,
			locales: [languages],
			referenceLocale: languages,
		}
	delete lock.site.migration
	if (migration) lock.site.migration = migration
	await mkdir(root, { recursive: true })
	await writeFile(path.join(root, SITE_LOCK), stringify(lock), 'utf8')
	if (!migration) return
	await mkdir(path.join(root, migration.dataDir), { recursive: true })
	await writeFile(
		path.join(root, migration.dataDir, SOURCE_FILE),
		source ?? (await sourceText(languages)),
		'utf8',
	)
}
