import { spawn } from 'node:child_process'
import type { Readable } from 'node:stream'

export type SqlValue = string | number | null
export type SqlRow = SqlValue[]

const TABLE_COLUMNS = {
	wp_postmeta: ['meta_id', 'post_id', 'meta_key', 'meta_value'],
	wp_posts: [
		'ID',
		'post_author',
		'post_date',
		'post_date_gmt',
		'post_content',
		'post_title',
		'post_excerpt',
		'post_status',
		'comment_status',
		'ping_status',
		'post_password',
		'post_name',
		'to_ping',
		'pinged',
		'post_modified',
		'post_modified_gmt',
		'post_content_filtered',
		'post_parent',
		'guid',
		'menu_order',
		'post_type',
		'post_mime_type',
		'comment_count',
	],
	wp_term_relationships: ['object_id', 'term_taxonomy_id', 'term_order'],
	wp_term_taxonomy: ['term_taxonomy_id', 'term_id', 'taxonomy', 'description', 'parent', 'count'],
	wp_termmeta: ['meta_id', 'term_id', 'meta_key', 'meta_value'],
	wp_terms: ['term_id', 'name', 'slug', 'term_group'],
} as const

export type SupportedTable = keyof typeof TABLE_COLUMNS
export type SqlRecord = Record<string, SqlValue>
export type ParsedTables = Record<SupportedTable, SqlRecord[]>

const supportedTables = new Set<string>(Object.keys(TABLE_COLUMNS))

function unescapeMysql(value: string): string {
	return value.replace(/\\([0bnrtZ"'\\])/g, (_, escaped: string) => {
		const replacements: Record<string, string> = {
			'0': '\0',
			b: '\b',
			n: '\n',
			r: '\r',
			t: '\t',
			Z: '\u001a',
			'"': '"',
			"'": "'",
			'\\': '\\',
		}
		return replacements[escaped] ?? escaped
	})
}

function convertValue(raw: string, quoted: boolean): SqlValue {
	if (quoted) return unescapeMysql(raw)
	if (raw === 'NULL') return null
	const numeric = Number(raw)
	return Number.isNaN(numeric) ? raw : numeric
}

class InsertRowParser {
	private field = ''
	private fields: SqlRow = []
	private inQuote = false
	private escaped = false
	private quoted = false
	private inRow = false
	private statementComplete = false
	private readonly onRow: (row: SqlRow) => void

	constructor(onRow: (row: SqlRow) => void) {
		this.onRow = onRow
	}

	get complete(): boolean {
		return this.statementComplete
	}

	write(chunk: string): void {
		for (const char of chunk) {
			if (!this.inRow) {
				if (char === '(') {
					this.inRow = true
					this.fields = []
					this.field = ''
					this.quoted = false
				} else if (char === ';') {
					this.statementComplete = true
				}
				continue
			}
			if (this.inQuote) {
				if (this.escaped) {
					this.field += `\\${char}`
					this.escaped = false
				} else if (char === '\\') {
					this.escaped = true
				} else if (char === "'") {
					this.inQuote = false
				} else {
					this.field += char
				}
				continue
			}
			if (char === "'" && this.field === '') {
				this.inQuote = true
				this.quoted = true
			} else if (char === ',' || char === ')') {
				this.fields.push(convertValue(this.field, this.quoted))
				this.field = ''
				this.quoted = false
				if (char === ')') {
					this.onRow(this.fields)
					this.inRow = false
				}
			} else if (!/\s/.test(char) || this.field !== '') {
				this.field += char
			}
		}
	}
}

export async function parseSqlStream(stream: Readable): Promise<ParsedTables> {
	stream.setEncoding('utf8')
	const tables: ParsedTables = {
		wp_postmeta: [],
		wp_posts: [],
		wp_term_relationships: [],
		wp_term_taxonomy: [],
		wp_termmeta: [],
		wp_terms: [],
	}
	let header = ''
	let mode: 'header' | 'relevant' | 'skip' = 'header'
	let rowParser: InsertRowParser | null = null

	const startStatement = () => {
		header = ''
		mode = 'header'
		rowParser = null
	}
	startStatement()

	for await (const rawChunk of stream) {
		const chunk = rawChunk.toString('utf8')
		let segmentStart = 0
		for (let index = 0; index <= chunk.length; index += 1) {
			const isEnd = index === chunk.length
			const isNewline = !isEnd && chunk[index] === '\n'
			if (!isEnd && !isNewline) continue
			const segment = chunk.slice(segmentStart, index)
			if (mode === 'header') {
				header += segment
				const match = /^INSERT INTO `([^`]+)`\s+VALUES\s*/s.exec(header)
				if (match) {
					const table = match?.[1]
					if (table && supportedTables.has(table)) {
						mode = 'relevant'
						const columns = TABLE_COLUMNS[table as SupportedTable]
						rowParser = new InsertRowParser((row) => {
							if (row.length !== columns.length) {
								throw new Error(
									`Unexpected ${table} row width: ${row.length}, expected ${columns.length}`,
								)
							}
							tables[table as SupportedTable].push(
								Object.fromEntries(
									columns.map((column, columnIndex) => [
										column,
										row[columnIndex] ?? null,
									]),
								),
							)
						})
						rowParser.write(header.slice(match[0].length))
					} else {
						mode = 'skip'
					}
					header = ''
				} else if (
					header.length > 256 ||
					(!'INSERT INTO '.startsWith(header) && !header.startsWith('INSERT INTO '))
				) {
					mode = 'skip'
					header = ''
				}
			} else if (mode === 'relevant') {
				rowParser?.write(segment)
			}
			if (isNewline) {
				if (mode === 'relevant' && !rowParser?.complete) {
					rowParser?.write('\n')
				} else if (mode === 'header' && header.startsWith('INSERT INTO ')) {
					header += '\n'
				} else {
					startStatement()
				}
			}
			segmentStart = index + 1
		}
	}
	return tables
}

export async function parseSqlZip(zipPath: string): Promise<ParsedTables> {
	const child = spawn('unzip', ['-p', zipPath, 'wp-content/mysql.sql'], {
		stdio: ['ignore', 'pipe', 'pipe'],
	})
	let stderr = ''
	child.stderr.setEncoding('utf8')
	child.stderr.on('data', (chunk: string) => {
		stderr += chunk
	})
	const completion = new Promise<number | null>((resolve, reject) => {
		child.once('error', reject)
		child.once('close', resolve)
	})
	const [tables, exitCode] = await Promise.all([parseSqlStream(child.stdout), completion])
	if (exitCode !== 0) throw new Error(`Unable to read SQL ZIP: ${stderr.trim()}`)
	return tables
}
