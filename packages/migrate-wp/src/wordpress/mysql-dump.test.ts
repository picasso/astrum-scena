import { Readable } from 'node:stream'

import { describe, expect, it } from 'vitest'

import { makeTempDir, parseDumpTables, removeDir, zipDump } from '../__fixtures__/wordpress/dump.ts'
import { parseSqlStream, parseSqlZip } from './mysql-dump.ts'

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
		const dump = "INSERT INTO `wp_terms` VALUES (3,'Италия','italy',0);\n"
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
			'INSERT INTO `wp_terms`',
			'VALUES',
			"(3,'Italy','italy',0),",
			"(4,'Japan','japan',0);",
			'',
		].join('\n')
		const tables = await parseSqlStream(Readable.from([dump]))
		expect(tables.wp_terms).toEqual([
			{ term_id: 3, name: 'Italy', slug: 'italy', term_group: 0 },
			{ term_id: 4, name: 'Japan', slug: 'japan', term_group: 0 },
		])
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

	it('fails on a zip without the dump', async () => {
		await expect(parseSqlZip('/nonexistent/wordpress.zip')).rejects.toThrow(
			/Unable to read SQL ZIP/,
		)
	})
})
