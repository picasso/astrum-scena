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

export type MediaVariant = 'zu-media' | 'wp-media-folder'

// SQL rows appended to a statement of the dump, by the text that ends it
function appendRows(sql: string, end: string, rows: string): string {
	if (!sql.includes(end)) throw new Error(`the synthetic dump has no "${end}"`)
	return sql.replace(end, `${end.slice(0, -1)},${rows};`)
}

function replaceOnce(sql: string, from: string, to: string): string {
	if (!sql.includes(from)) throw new Error(`the synthetic dump has no "${from}"`)
	return sql.replace(from, to)
}

const POST_TAIL = `'publish','closed','closed',''`
const POST_DATES = `'2020-05-01 10:00:00','2020-05-01 10:00:00'`

// a post of the dump: a video post with an `[embed]`, and a standard one with an iframe
const FORMAT_POSTS = [
	`(1032,1,${POST_DATES},'[:ru]Видео с причала.\\n[embed]https://video.example/1[/embed][:en]A video of the pier.\\n[embed]https://video.example/1[/embed][:]','[:ru]Причал на видео[:en]The Pier on Video[:]','',${POST_TAIL},'pier-video','','',${POST_DATES},'',0,'https://example.test/?p=1032',0,'post','',0)`,
	`(1033,1,${POST_DATES},'[:ru]Запись со встраиванием.\\n<iframe src=\\"https://video.example/2\\"></iframe>[:en]A post with an embed.\\n<iframe src=\\"https://video.example/2\\"></iframe>[:]','[:ru]Гавань в плеере[:en]The Harbor in a Player[:]','',${POST_TAIL},'harbor-player','','',${POST_DATES},'',0,'https://example.test/?p=1033',0,'post','',0)`,
].join(',')

// the dump of a site whose media library is the plugin's: the salt flats album shows its folders, the
// harbor album names a missing folder, the pier photo sits in a private folder, and two posts add a
// video post and an embed. zu-media: `ids="folder:N"`, `randset`, the termmeta `lock` and a child
// folder of the locked one; WP Media Folder: `wpmf_folder_id`, a folder private by its name and a
// `lock` the plugin does not have
export async function mediaDump(variant: MediaVariant): Promise<string> {
	const isZu = variant === 'zu-media'
	const taxonomy = isZu ? 'zumedia-folders' : 'wpmf-category'
	let sql = await readFile(SQL_PATH, 'utf8')
	sql = appendRows(sql, "'application/pdf',0);", FORMAT_POSTS)
	sql = replaceOnce(
		sql,
		'[gallery ids=\\"1106,1107\\"]',
		isZu ? '[gallery ids=\\"folder:302\\"]' : '[gallery wpmf_folder_id=\\"302,303\\"]',
	)
	sql = replaceOnce(
		sql,
		'[gallery albums=\\"301\\"]',
		isZu
			? '[gallery randset=\\"301\\"]\\n[gallery ids=\\"folder:399\\"]\\n[gallery randset=\\"true\\"]'
			: '[gallery wpmf_folder_id=\\"301,399\\"]',
	)
	sql = replaceOnce(sql, "(1301,301,'wpmf-category','',0,1);", `(1301,301,'${taxonomy}','',0,1);`)
	sql = appendRows(
		sql,
		"(301,'Harbor folder','harbor',0);",
		[
			isZu ? "(302,'Salt folder','salt-folder',0)" : "(302,'Salt dawn','salt-dawn-folder',0)",
			isZu
				? "(303,'Pier folder','pier-folder',0)"
				: "(303,'Salt crust','salt-crust-folder',0)",
			isZu
				? "(304,'Lighthouse folder','lighthouse-folder',0)"
				: "(304,'Pier_private','pier-private',0)",
			"(401,'post-format-video','post-format-video',0)",
		].join(','),
	)
	sql = appendRows(
		sql,
		`(1301,301,'${taxonomy}','',0,1);`,
		[
			`(1302,302,'${taxonomy}','',0,2)`,
			`(1303,303,'${taxonomy}','',0,1)`,
			`(1304,304,'${taxonomy}','',${isZu ? 303 : 0},1)`,
			"(1401,401,'post_format','',0,1)",
		].join(','),
	)
	sql = appendRows(
		sql,
		'(1103,1301,0);',
		[
			'(1106,1302,0)',
			isZu ? '(1107,1302,0)' : '(1107,1303,0)',
			isZu ? '(1101,1303,0),(1102,1304,0)' : '(1101,1304,0)',
			'(1032,1401,0)',
		].join(','),
	)
	return appendRows(
		sql,
		"(1,301,'wpmf_order','1');",
		isZu ? "(2,303,'lock','1'),(3,302,'lock','0')" : "(2,303,'lock','1')",
	)
}

// the source config of the media dump: its adapter, and the video post format as an article
export async function mediaSource(variant: MediaVariant): Promise<string> {
	const media =
		variant === 'zu-media'
			? 'media: { adapter: zu-media, inheritPrivacy: true }'
			: 'media: { adapter: wp-media-folder, privatePattern: _private }'
	const text = await readFile(SOURCE_PATH, 'utf8')
	const line = text.split('\n').find((item) => item.startsWith('media:'))
	if (!line) throw new Error('the source config of the synthetic dump has no media')
	return `${text.replace(line, media)}postFormats: { video: article }\n`
}

const attachmentRow = (id: number, name: string): string =>
	`(${id},1,${POST_DATES},'','${name}','',${POST_TAIL},'photo-${id}','','',${POST_DATES},'',0,'https://example.test/wp-content/uploads/${id}.jpg',0,'attachment','image/jpeg',0)`

// the file of an attachment and its frame size, in the columns of `wp_postmeta`
function attachmentMeta(id: number, file: string, width: number, height: number): string {
	const metadata = `a:3:{s:5:"width";i:${width};s:6:"height";i:${height};s:4:"file";s:${Buffer.byteLength(file)}:"${file}";}`
	return [
		`(${id * 10},${id},'_wp_attached_file','${file}')`,
		`(${id * 10 + 1},${id},'_wp_attachment_metadata','${metadata.replaceAll('"', '\\"')}')`,
	].join(',')
}

const documentRow = (
	id: number,
	type: 'page' | 'post',
	slug: string,
	title: string,
	body: readonly string[],
	status = 'publish',
): string =>
	`(${id},1,${POST_DATES},'${body.join('\\n\\n').replaceAll('"', '\\"')}','${title}','','${status}','closed','closed','','${slug}','','',${POST_DATES},'',0,'https://example.test/?p=${id}',0,'${type}','',0)`

const inlineImage = (id: number): string =>
	`<img class="alignleft wp-image-${id}" src="${id}.jpg" />`

// the dump of a site of one language whose corpus holds what a first import trips over: an album with
// an attachment the dump lacks and a photo uploaded twice, file names that are not ASCII or give one
// ID, photos inside the text of an article, a WordPress draft and a page outside the sections
export async function trialDump(): Promise<string> {
	let sql = await monolingualDump('ru')
	sql = replaceOnce(sql, 'ids=\\"1101,1102,1199\\"', 'ids=\\"1101,1108,1102,1199\\"')
	sql = appendRows(
		sql,
		"'application/pdf',0);",
		[
			attachmentRow(1108, 'Причал ещё раз'),
			attachmentRow(1109, 'Закат'),
			attachmentRow(1110, 'Соль'),
			documentRow(
				1040,
				'post',
				encodeURIComponent('закат-в-гавани').toLowerCase(),
				'Закат в гавани',
				[
					'<h2>Закат в гавани</h2>',
					'Мы вышли к воде вечером и долго ждали света.',
					inlineImage(1109),
					'Мы вышли к воде вечером и увидели маяк на том берегу.',
					`<a href="https://example.test/pier.jpg">${inlineImage(1108)}</a> Причал <strong>пустой</strong>, лодки ушли.`,
					inlineImage(1110),
				],
			),
			documentRow(1041, 'post', 'unfinished', 'Набросок', ['Ещё не дописано.'], 'draft'),
			documentRow(1004, 'page', 'contacts', 'Контакты', ['Пишите письма.']),
		].join(','),
	)
	return appendRows(
		sql,
		'\\"keywords\\";a:0:{}}}\');',
		[
			attachmentMeta(1108, '2021/02/harbor-01.jpg', 1600, 1067),
			attachmentMeta(1109, '2021/02/Закат.jpg', 1600, 1067),
			attachmentMeta(1110, '2021/02/salt_02.jpg', 900, 600),
		].join(','),
	)
}
