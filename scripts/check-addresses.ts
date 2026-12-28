import { lstat, readFile } from 'node:fs/promises'

import { isMain, repositoryFiles } from './lib/cli.ts'
import { CORE_SRC } from './lib/site-root.ts'

// gate: every address of a site comes from `siteRoutes`, which knows whether the locale is in it and
// what the album section is called (`addresses` of site.yaml). An address put together anywhere else is
// right on a site with the default settings only, so no build of the demo would show it. Tests and
// fixtures name whole addresses to compare with and are exempt; e2e specs run on a site with other
// settings and are not.

const BUILDER_FILES = [`${CORE_SRC}/lib/content/routes.ts`, `${CORE_SRC}/config/addresses.ts`]
const SCANNED_TREES = [CORE_SRC, 'e2e']

const CODE_FILE = /\.(?:[cm]?[jt]sx?|astro)$/
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/
const FIXTURE_DIR = '__fixtures__'
const COMMENT_LINE = /^\s*(?:\/\/|\/?\*|<!--)/

// an expression that names a locale: `locale`, `lang`, `defaultLocale(site)`, `referenceLocale`
const LOCALE = String.raw`(?:[\w.]*\.)?(?:\w*[lL]ocales?|lang|language)\b(?:\([^()]*\)|\[[^\]]*\]|!)*`
const SECTIONS = '(?:portfolio|articles|contacts|courses)'

// a template that ends in a locale may be a key, `${id}/${locale}`, unless it starts with the slash or
// with an origin
const PATTERNS: readonly RegExp[] = [
	// `/${locale}`, `/${locale}/…`, `${origin}/${locale}` and `${x}/${locale}/…`
	new RegExp(String.raw`(?:\x60|[oO]rigin\})/\$\{\s*${LOCALE}\s*\}`, 'g'),
	new RegExp(String.raw`/\$\{\s*${LOCALE}\s*\}/`, 'g'),
	// '/' + locale
	new RegExp(String.raw`(['"\x60])[^'"\x60]*/\1\s*\+\s*${LOCALE}`, 'g'),
	// ['', locale, 'articles'].join('/')
	new RegExp(String.raw`\[[^\]]*\b${LOCALE}[^\]]*\]\s*\.join\(\s*['"]/['"]\s*\)`, 'g'),
	// a section written into an address: '/articles/', '/contacts', `${root}portfolio/`,
	// `${origin}/contacts`; `/{lang}/contacts/` is a template of site.yaml
	new RegExp(String.raw`(?:['"\x60]/|\}|\$\{[^{}]*\}/)${SECTIONS}(?=[/?#'"\x60])`, 'g'),
	// a locale written into one: '/en/about/', `${origin}/en/`
	/(?:['"`]|[oO]rigin\})\/[a-z]{2}(?=[/?#'"`])/g,
	// the default album segment as a value; `'album' | 'portfolio'` is a type of config keys
	/(?<!(?<!\|)\|\s*)(['"])portfolio\1(?!\s*(?:\|(?!\|)|:))/g,
]

// a quoted string or a template on one line; an apostrophe inside a word opens no string
const STRING = /`(?:\\.|[^`\\])*`|(?<!\w)(['"])(?:\\.|(?!\1)[^\\])*\1/g

// a backtick inside a quoted string is Markdown of a description, which may name an address
const withoutMarkdown = (text: string): string =>
	text.replace(STRING, (string) =>
		string.startsWith('`') ? string : string.replaceAll('`', ' '),
	)

export type Address = { file: string; line: number; text: string }

export function isScanned(file: string): boolean {
	if (BUILDER_FILES.includes(file)) return false
	if (!CODE_FILE.test(file) || TEST_FILE.test(file)) return false
	return !file.split('/').includes(FIXTURE_DIR)
}

export function findAddresses(file: string, source: string): Address[] {
	return source.split(/\r\n|\r|\n/).flatMap((text, index) => {
		if (COMMENT_LINE.test(text)) return []
		const code = withoutMarkdown(text)
		// one finding a line is enough to name it
		const found = PATTERNS.map((pattern) => [...code.matchAll(pattern)][0]?.[0]).find(Boolean)
		return found === undefined ? [] : [{ file, line: index + 1, text: found }]
	})
}

async function main(): Promise<void> {
	const offenders: Address[] = []
	let scanned = 0
	for (const file of repositoryFiles(SCANNED_TREES).filter(isScanned)) {
		const stats = await lstat(file).catch(() => null)
		if (stats?.isSymbolicLink()) continue
		// a file deleted in the working tree has nothing to scan; any other read error fails the gate
		const source = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
			if (error.code === 'ENOENT') return null
			throw error
		})
		if (source === null) continue
		scanned++
		offenders.push(...findAddresses(file, source))
	}
	if (scanned === 0) {
		console.error(
			`check:addresses FAILED — no source file found under ${SCANNED_TREES.join(', ')}`,
		)
		process.exitCode = 1
		return
	}
	if (offenders.length > 0) {
		console.error('check:addresses FAILED — addresses built outside the builder:')
		for (const { file, line, text } of offenders) console.error(`  - ${file}:${line}: ${text}`)
		console.error(
			`Take them from siteRoutes of ${BUILDER_FILES[0]}: pages through i18n/site-routes.ts, lib and the CLI as an argument, e2e from helpers.ts.`,
		)
		process.exitCode = 1
		return
	}
	console.log(`check:addresses OK (${scanned} files)`)
}

if (isMain(import.meta.url)) await main()
