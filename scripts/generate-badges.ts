import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { isMain } from './lib/cli.ts'

// renders the README badges from the core's package.json into .github/assets/, offline, so the
// GitHub page and the npm page (which loads them from main) show what the core declares; `--check`
// writes nothing and fails when a committed badge is stale

export const ASSETS_DIR = '.github/assets'
const CORE_MANIFEST = 'packages/core/package.json'

export type Badge = {
	file: string
	label: string
	message: string
	color: string
	textColor?: string
}

type CoreManifest = {
	version?: string
	license?: string
	engines?: { node?: string }
	peerDependencies?: { astro?: string }
}

export function badgesFor(core: CoreManifest): Badge[] {
	return [
		{ file: 'badge-npm.svg', label: 'npm', message: core.version ?? '', color: '#CB3837' },
		{
			file: 'badge-node.svg',
			label: 'Node',
			message: core.engines?.node ?? '',
			color: '#339933',
		},
		{
			file: 'badge-astro.svg',
			label: 'Astro',
			message: core.peerDependencies?.astro ?? '',
			color: '#BC52EE',
		},
		{
			file: 'badge-license.svg',
			label: 'License',
			message: core.license ?? '',
			color: '#FCBF00',
			textColor: '#222',
		},
	]
}

// approximate Verdana 10px advances of the upper-case text; textLength stretches the glyphs to
// this box, so small errors do not show
function textWidth(text: string, bold: boolean): number {
	let width = 0
	for (const ch of text) {
		if ('.:,'.includes(ch)) width += 3.6
		else if ('I '.includes(ch)) width += 4.2
		else if ('MW'.includes(ch)) width += 8.6
		else if ('^>=<+'.includes(ch)) width += 8.4
		else if (ch >= '0' && ch <= '9') width += 6.4
		else width += 7
	}
	return width * (bold ? 1.1 : 1) + LETTER_SPACING * text.length
}

const escapeXml = (text: string): string =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// the geometry of shields.io's for-the-badge style, so these sit flush next to its live CI badge
const HEIGHT = 28
const PAD = 24
const LETTER_SPACING = 1.25
const FONT = 'Verdana,Geneva,DejaVu Sans,sans-serif'

export function renderBadge({ label, message, color, textColor = '#fff' }: Badge): string {
	const labelText = label.toUpperCase()
	const messageText = message.toUpperCase()
	const labelLength = textWidth(labelText, false)
	const messageLength = textWidth(messageText, true)
	const labelWidth = Math.round(labelLength) + PAD
	const messageWidth = Math.round(messageLength) + PAD
	const width = labelWidth + messageWidth
	const aria = escapeXml(`${label}: ${message}`)
	const text = (x: number, length: number, value: string, attributes: string) =>
		`<text x="${x * 10}" y="175" transform="scale(.1)" textLength="${Math.round(length * 10)}" ${attributes}>${escapeXml(value)}</text>`

	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEIGHT}" role="img" aria-label="${aria}">
<title>${aria}</title>
<g shape-rendering="crispEdges">
<rect width="${labelWidth}" height="${HEIGHT}" fill="#555"/>
<rect x="${labelWidth}" width="${messageWidth}" height="${HEIGHT}" fill="${color}"/>
</g>
<g text-anchor="middle" font-family="${FONT}" text-rendering="geometricPrecision" font-size="100">
${text(labelWidth / 2, labelLength, labelText, 'fill="#fff"')}
${text(labelWidth + messageWidth / 2, messageLength, messageText, `fill="${textColor}" font-weight="bold"`)}
</g>
</svg>
`
}

function readBadge(path: string): string | undefined {
	try {
		return readFileSync(path, 'utf8')
	} catch {
		return undefined
	}
}

function main(): void {
	const check = process.argv.includes('--check')
	const badges = badgesFor(JSON.parse(readFileSync(CORE_MANIFEST, 'utf8')) as CoreManifest)
	const empty = badges.filter((badge) => !badge.message).map((badge) => badge.file)
	if (empty.length > 0) {
		console.error(`badges FAILED: no value in ${CORE_MANIFEST} for ${empty.join(', ')}`)
		process.exitCode = 1
		return
	}
	if (check) {
		const stale = badges
			.filter((badge) => readBadge(join(ASSETS_DIR, badge.file)) !== renderBadge(badge))
			.map((badge) => badge.file)
		if (stale.length > 0) {
			console.error(`check:badges FAILED: ${stale.join(', ')} out of date, run "pnpm badges"`)
			process.exitCode = 1
			return
		}
		console.log('check:badges OK (the README badges match the core manifest)')
		return
	}
	mkdirSync(ASSETS_DIR, { recursive: true })
	for (const badge of badges) {
		writeFileSync(join(ASSETS_DIR, badge.file), renderBadge(badge))
		console.log(`${badge.file}: ${badge.label} ${badge.message}`)
	}
}

if (isMain(import.meta.url)) main()
