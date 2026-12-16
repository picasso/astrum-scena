import path from 'node:path'
import { Readable } from 'node:stream'

import { describe, expect, it } from 'vitest'

import {
	makeTempDir,
	parseDumpTables,
	prefixedDump,
	removeDir,
	zipDump,
} from '../__fixtures__/wordpress/dump.ts'
import { parseSqlStream, parseSqlZip } from './mysql-dump.ts'

// a dump without `wp_posts` rows is an error, so every dump of these tests carries one
const POST_INSERT =
	"INSERT INTO `wp_posts` VALUES (1,2,'2020-01-01','2020-01-01','','Title','','publish','open','open','','slug','','','2020-01-01','2020-01-01','',0,'https://example.test/?p=1',0,'page','',0);"

const parse = (dump: string, tablePrefix?: string) =>
	parseSqlStream(Readable.from([dump]), { tablePrefix })

describe('parseSqlStream', () => {
	it('streams supported INSERTs and skips other tables', async () => {
		const dump = [
			"INSERT INTO `wp_posts` VALUES (1,2,'2020-01-01','2020-01-01','Text\\nline','[:ru]Фото[:en]Photo[:]','','publish','open','open','','slug','','','2020-01-01','2020-01-01','',0,'https://example.test/?p=1',0,'attachment','image/jpeg',0);",
			"INSERT INTO `wp_users` VALUES (1,'secret');",
			"INSERT INTO `wp_terms` VALUES (3,'Italy','italy',0);",
			'',
		].join('\n')
		const chunks = Array.from({ length: Math.ceil(dump.length / 17) }, (_, index) =>
			dump.slice(index * 17, index * 17 + 17),
		)
		const tables = await parseSqlStream(Readable.from(chunks))
		expect(tables.wp_posts).toHaveLength(1)
		expect(tables.wp_posts[0]?.post_content).toBe('Text\nline')
		expect(tables.wp_posts[0]?.ID).toBe(1)
		expect(tables.wp_terms).toEqual([
			{ term_id: 3, name: 'Italy', slug: 'italy', term_group: 0 },
		])
	})

	it('keeps a UTF-8 character split across Buffer chunks', async () => {
		const dump = `${POST_INSERT}\nINSERT INTO \`wp_terms\` VALUES (3,'Италия','italy',0);\n`
		const bytes = Buffer.from(dump)
		const cyrillicOffset = bytes.indexOf(Buffer.from('И'))
		const tables = await parseSqlStream(
			Readable.from([
				bytes.subarray(0, cyrillicOffset + 1),
				bytes.subarray(cyrillicOffset + 1),
			]),
		)
		expect(tables.wp_terms[0]?.name).toBe('Италия')
	})

	it('parses a multi-line INSERT with several rows', async () => {
		const dump = [
			POST_INSERT,
			'INSERT INTO `wp_terms`',
			'VALUES',
			"(3,'Italy','italy',0),",
			"(4,'Japan','japan',0);",
			'',
		].join('\n')
		const tables = await parse(dump)
		expect(tables.wp_terms).toEqual([
			{ term_id: 3, name: 'Italy', slug: 'italy', term_group: 0 },
			{ term_id: 4, name: 'Japan', slug: 'japan', term_group: 0 },
		])
	})
})

describe('parseSqlStream table prefix', () => {
	it('keeps the rows of another prefix under the canonical table keys', async () => {
		const tables = await parse(await prefixedDump('xy_'), 'xy_')
		expect(tables.wp_posts.length).toBeGreaterThan(0)
		expect(tables).toEqual(await parseDumpTables())
	})

	it('fails on a prefix that does not match and names the posts tables it saw', async () => {
		await expect(parse(await prefixedDump('xy_'))).rejects.toThrow(
			/no rows of `wp_posts` \(table prefix `wp_`\).*`xy_posts`/,
		)
	})

	it('does not read the posts of another install of a multisite dump', async () => {
		const dump = POST_INSERT.replace('`wp_posts`', '`wp_2_posts`')
		await expect(parse(dump)).rejects.toThrow(/`wp_2_posts`/)
	})
})

describe('parseSqlStream INSERT header', () => {
	it('places values by the column list of the INSERT, not by their position', async () => {
		const dump = [
			POST_INSERT,
			"INSERT INTO `wp_terms` (`slug`, `term_group`, `name`, `term_id`, `extra`) VALUES ('italy',0,'Italy',3,'x');",
			'',
		].join('\n')
		expect((await parse(dump)).wp_terms).toEqual([
			{ term_id: 3, name: 'Italy', slug: 'italy', term_group: 0 },
		])
	})

	it('fails on a column list without a canonical column and names it', async () => {
		const dump = [
			POST_INSERT,
			"INSERT INTO `wp_terms` (`term_id`,`name`,`term_group`) VALUES (3,'Italy',0);",
		].join('\n')
		await expect(parse(dump)).rejects.toThrow(/`wp_terms` lacks the column `slug`/)
	})

	it('reads an indented INSERT', async () => {
		const dump = [
			`  ${POST_INSERT}`,
			"\tINSERT INTO `wp_terms` VALUES (3,'Italy','italy',0);",
		].join('\n')
		const tables = await parse(dump)
		expect(tables.wp_posts).toHaveLength(1)
		expect(tables.wp_terms).toHaveLength(1)
	})
})

describe('parseSqlStream truncated dump', () => {
	it.each([
		['inside a quoted value', "INSERT INTO `wp_terms` VALUES (3,'Ita"],
		['inside a row', 'INSERT INTO `wp_terms` VALUES (3,'],
		[
			'after a row without the closing semicolon',
			"INSERT INTO `wp_terms` VALUES (3,'Italy','italy',0),",
		],
		['inside a table it does not keep', "INSERT INTO `wp_users` VALUES (1,'edi"],
	])('fails when the dump ends %s', async (_, tail) => {
		await expect(parse(`${POST_INSERT}\n${tail}`)).rejects.toThrow(
			/SQL dump is truncated inside INSERT INTO `wp_(terms|users)`/,
		)
	})

	it('fails when the dump ends inside the INSERT keyword', async () => {
		await expect(parse(`${POST_INSERT}\nINSERT IN`)).rejects.toThrow(
			/SQL dump is truncated inside the INSERT header: INSERT IN/,
		)
	})

	it('fails on an INSERT header that never reaches VALUES instead of skipping it', async () => {
		const columns = Array.from({ length: 400 }, (_, index) => `\`column_${index}\``).join(',')
		await expect(
			parse(`${POST_INSERT}\nINSERT INTO \`wp_terms\` (${columns})\nVAL (1);\n`),
		).rejects.toThrow(
			/INSERT header exceeds 4096 characters without VALUES: INSERT INTO `wp_terms`/,
		)
	})

	it('parses the same dump when it is complete', async () => {
		const tables = await parse(
			`${POST_INSERT}\nINSERT INTO \`wp_terms\` VALUES (3,'Italy','italy',0);\n`,
		)
		expect(tables.wp_terms).toHaveLength(1)
	})
})

describe('parseSqlZip', () => {
	it('reads the dump of a SQL zip and skips the tables it does not know', async () => {
		const directory = await makeTempDir()
		try {
			const tables = await parseSqlZip(await zipDump(directory))
			expect(tables).toEqual(await parseDumpTables())
			expect(tables.wp_posts.length).toBeGreaterThan(0)
			expect(Object.keys(tables)).not.toContain('wp_users')
		} finally {
			await removeDir(directory)
		}
	})

	it('reads a zip of another prefix and stops unzip when the dump is broken', async () => {
		const directory = await makeTempDir()
		try {
			const prefixed = await parseSqlZip(
				await zipDump(path.join(directory, 'prefixed'), await prefixedDump('xy_')),
				{ tablePrefix: 'xy_' },
			)
			expect(prefixed).toEqual(await parseDumpTables())
			const truncated = await zipDump(
				path.join(directory, 'truncated'),
				`${POST_INSERT}\nINSERT INTO \`wp_terms\` VALUES (3,'Ita`,
			)
			await expect(parseSqlZip(truncated)).rejects.toThrow(/truncated/)
		} finally {
			await removeDir(directory)
		}
	})

	it('fails on a zip without the dump', async () => {
		await expect(parseSqlZip('/nonexistent/wordpress.zip')).rejects.toThrow(
			/Unable to read SQL ZIP/,
		)
	})
})
