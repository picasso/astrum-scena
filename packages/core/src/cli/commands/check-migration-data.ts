import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { loadSiteSection } from '../../config/loader.ts'
import { type CliContext, label } from '../context.ts'

// the data and the reports of an open migration phase enter git with the texts of the old site, and an
// email address there stays in its history. The gate names the place and never the address, since the
// log of a CI run is read by others too. A site without the phase, or with it closed, has nothing to
// check

const GATE = 'check migration-data'

// the at sign as text, in a URL and as an HTML entity
const AT_SIGN = /@|%40|&#0*64;|&#x0*40;|&commat;/gi
// the bounds of an address keep the search linear on a corpus whose lines are whole documents
const MAX_LOCAL = 64
const MAX_DOMAIN = 255
const LOCAL_END = /[\p{L}\p{N}._%+-]*[\p{L}\p{N}_%+-]$/u
const DOMAIN_START = /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62})\.)+([\p{L}]{2,63})(?![\p{L}\p{N}])/u
// `photo@2x.png` is a file name
const FILE_EXTENSIONS = new Set(
	'avif css gif heic html ico jpeg jpg js json map mjs png svg tif tiff ts webp yaml yml'.split(
		' ',
	),
)

// the bounds of each address of a text
function addresses(text: string): { start: number; end: number }[] {
	return [...text.matchAll(AT_SIGN)].flatMap((match) => {
		const at = match.index + match[0].length
		const domain = DOMAIN_START.exec(text.slice(at, at + MAX_DOMAIN))
		const local = LOCAL_END.exec(text.slice(Math.max(0, match.index - MAX_LOCAL), match.index))
		if (!domain || !local || FILE_EXTENSIONS.has(domain[1]!.toLowerCase())) return []
		return [{ start: match.index - local[0].length, end: at + domain[0].length }]
	})
}

export const hasEmail = (text: string): boolean => addresses(text).length > 0

const redact = (text: string): string =>
	addresses(text).reduceRight(
		(rest, { start, end }) => `${rest.slice(0, start)}<address>${rest.slice(end)}`,
		text,
	)

// a path without its addresses, one that ends in the extension of the file among them
function redactPath(file: string): string {
	const whole = redact(file)
	const extension = path.extname(whole)
	return `${redact(whole.slice(0, whole.length - extension.length))}${extension}`
}

function filesUnder(directory: string): string[] {
	try {
		return readdirSync(directory, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => path.join(entry.parentPath, entry.name))
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
		throw error
	}
}

// a file with a NUL byte is an image or an archive
const isBinary = (bytes: Buffer): boolean => bytes.includes(0)

export function checkMigrationData(context: CliContext): number {
	const migration = loadSiteSection(context.root, 'migration')
	if (!migration || migration.closed) {
		context.out(`${GATE} OK (${migration ? 'the migration phase is closed' : 'no migration'})`)
		return 0
	}
	const directories = [migration.dataDir, migration.reportsDir]
	// one directory may lie inside the other
	const files = new Set(
		directories.flatMap((directory) => filesUnder(path.join(context.root, directory))),
	)
	const found = [...files].sort().flatMap((file) => {
		const place = redactPath(label(context, file))
		const relative = path.relative(context.root, file)
		const inPath = redactPath(relative) === relative ? [] : [`${place} (its path)`]
		const bytes = readFileSync(file)
		if (isBinary(bytes)) return inPath
		const lines = bytes.toString('utf8').split('\n')
		return [
			...inPath,
			...lines.flatMap((line, index) => (hasEmail(line) ? [`${place}:${index + 1}`] : [])),
		]
	})
	if (found.length > 0) {
		context.err(
			`${GATE} FAIL: an email address in the migration data, which would stay in the git history; remove it before the commit:\n${found.map((place) => `  - ${place}`).join('\n')}`,
		)
		return 1
	}
	context.out(`${GATE} OK (${files.size} files: ${directories.join(', ')})`)
	return 0
}
