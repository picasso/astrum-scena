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

export type SqlDumpOptions = {
	// the table prefix of the WordPress install, `wp_` by default; rows land under the canonical
	// `wp_*` keys whatever it is
	tablePrefix?: string
}

export const DEFAULT_TABLE_PREFIX = 'wp_'

const INSERT_KEYWORD = 'INSERT INTO '
// a column list of every WordPress table fits well below it; a longer header is not an INSERT we read
const MAX_HEADER_LENGTH = 4096
const INSERT_HEADER_RE = /^\s*INSERT INTO `([^`]+)`\s*(?:\(([^)]*)\)\s*)?VALUES\s*/s

function parseColumnList(list: string): string[] {
	return list.split(',').map((column) => column.trim().replace(/^`|`$/g, ''))
}

// the position of each canonical column in a row: the listed order when the INSERT names its
// columns, the canonical order otherwise
function columnPositions(
	table: SupportedTable,
	sourceTable: string,
	listed: string[] | null,
): { positions: number[]; width: number } {
	const columns = TABLE_COLUMNS[table]
	if (listed === null)
		return { positions: columns.map((_, index) => index), width: columns.length }
	const positions = columns.map((column) => {
		const position = listed.indexOf(column)
		if (position === -1) {
			throw new Error(`INSERT INTO \`${sourceTable}\` lacks the column \`${column}\``)
		}
		return position
	})
	return { positions, width: listed.length }
}

function emptyTables(): ParsedTables {
	return {
		wp_postmeta: [],
		wp_posts: [],
		wp_term_relationships: [],
		wp_term_taxonomy: [],
		wp_termmeta: [],
		wp_terms: [],
	}
}

export async function parseSqlStream(
	stream: Readable,
	{ tablePrefix = DEFAULT_TABLE_PREFIX }: SqlDumpOptions = {},
): Promise<ParsedTables> {
	stream.setEncoding('utf8')
	const tables = emptyTables()
	const seenTables = new Set<string>()
	const canonicalTable = (sourceTable: string): SupportedTable | null => {
		if (!sourceTable.startsWith(tablePrefix)) return null
		const canonical = `${DEFAULT_TABLE_PREFIX}${sourceTable.slice(tablePrefix.length)}`
		return supportedTables.has(canonical) ? (canonical as SupportedTable) : null
	}

	let header = ''
	let mode: 'header' | 'insert' | 'skip' = 'header'
	let rowParser: InsertRowParser | null = null
	let currentTable = ''

	const startStatement = () => {
		header = ''
		mode = 'header'
		rowParser = null
		currentTable = ''
	}

	// every INSERT runs through the row parser, so a dump cut inside any of them is caught; only the
	// rows of the supported tables are kept
	const insertParser = (sourceTable: string, columnList: string | undefined): InsertRowParser => {
		const table = canonicalTable(sourceTable)
		if (table === null) return new InsertRowParser(() => {})
		const columns = TABLE_COLUMNS[table]
		const { positions, width } = columnPositions(
			table,
			sourceTable,
			columnList === undefined ? null : parseColumnList(columnList),
		)
		return new InsertRowParser((row) => {
			if (row.length !== width) {
				throw new Error(
					`Unexpected ${sourceTable} row width: ${row.length}, expected ${width}`,
				)
			}
			tables[table].push(
				Object.fromEntries(
					columns.map((column, index) => [column, row[positions[index]!] ?? null]),
				),
			)
		})
	}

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
				const match = INSERT_HEADER_RE.exec(header)
				const pending = header.trimStart()
				if (match) {
					const sourceTable = match[1]!
					seenTables.add(sourceTable)
					currentTable = sourceTable
					mode = 'insert'
					rowParser = insertParser(sourceTable, match[2])
					rowParser.write(header.slice(match[0].length))
					header = ''
				} else if (
					header.length > MAX_HEADER_LENGTH &&
					pending.startsWith(INSERT_KEYWORD)
				) {
					throw new Error(
						`INSERT header exceeds ${MAX_HEADER_LENGTH} characters without VALUES: ${pending.slice(0, 80)}`,
					)
				} else if (
					header.length > MAX_HEADER_LENGTH ||
					(!INSERT_KEYWORD.startsWith(pending) && !pending.startsWith(INSERT_KEYWORD))
				) {
					mode = 'skip'
					header = ''
				}
			} else if (mode === 'insert') {
				rowParser!.write(segment)
			}
			if (isNewline) {
				if (mode === 'insert' && !rowParser!.complete) {
					rowParser!.write('\n')
				} else if (mode === 'header' && header.trimStart().startsWith(INSERT_KEYWORD)) {
					header += '\n'
				} else {
					startStatement()
				}
			}
			segmentStart = index + 1
		}
	}

	if (mode === 'insert' && !rowParser!.complete) {
		throw new Error(`SQL dump is truncated inside INSERT INTO \`${currentTable}\``)
	}
	const pendingHeader = header.trim()
	if (
		mode === 'header' &&
		pendingHeader !== '' &&
		(pendingHeader.startsWith(INSERT_KEYWORD) || INSERT_KEYWORD.startsWith(pendingHeader))
	) {
		throw new Error(
			`SQL dump is truncated inside the INSERT header: ${header.trim().slice(0, 80)}`,
		)
	}
	if (tables.wp_posts.length === 0) {
		const postTables = [...seenTables].filter((table) => table.endsWith('posts'))
		throw new Error(
			`SQL dump has no rows of \`${tablePrefix}posts\` (table prefix \`${tablePrefix}\`); ` +
				(postTables.length > 0
					? `it inserts into ${postTables.map((table) => `\`${table}\``).join(', ')}, so pass the prefix of one of them`
					: 'it inserts into no table ending in `posts`'),
		)
	}
	return tables
}

export async function parseSqlZip(
	zipPath: string,
	options: SqlDumpOptions = {},
): Promise<ParsedTables> {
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
	// awaited below on every path; this only keeps an early rejection from counting as unhandled
	completion.catch(() => {})
	const unreadable = () => new Error(`Unable to read SQL ZIP: ${stderr.trim()}`)
	let tables: ParsedTables
	try {
		tables = await parseSqlStream(child.stdout, options)
	} catch (error) {
		// a parse error leaves unzip writing into a pipe nobody reads, so it is stopped; when unzip
		// had failed on its own, its error explains the empty or broken dump better
		child.kill()
		const exitCode = await completion
		if (exitCode !== null && exitCode !== 0) throw unreadable()
		throw error
	}
	if ((await completion) !== 0) throw unreadable()
	return tables
}
