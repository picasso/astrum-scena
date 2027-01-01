import { readFileSync } from 'node:fs'
import path from 'node:path'

import { PHOTO_MATCHES_PATH } from '../../packages/core/src/cli/photos/contract.ts'
import {
	COMMANDS,
	CONTRACTS,
	type Gate,
	GATES,
	OPTION_DESCRIPTIONS,
	optionName,
} from '../../packages/core/src/cli/registry.ts'
import { SITE_LOCK_PATH } from '../../packages/core/src/config/lock.ts'
import { CONSUMER_ENV } from '../../packages/core/src/consumer-env.ts'
import { ENTRY_POINT_DESCRIPTIONS } from '../../packages/core/src/entry-points.ts'
import { englishTexts } from '../../packages/core/src/i18n/dictionaries.ts'
import { SITE_DICTIONARY_PATH } from '../../packages/core/src/i18n/site-dictionary-path.ts'
import {
	DIRECTIVE_ATTRIBUTES,
	DIRECTIVE_DESCRIPTIONS,
	type DirectiveAttribute,
	type DirectiveName,
} from '../../packages/core/src/lib/blocks/directives.ts'
import { POINTS, type ReplacementPoint } from '../../packages/core/src/overrides/points.ts'
import { TOKEN_DESCRIPTIONS } from '../../packages/core/src/styles/token-descriptions.ts'
import { layoutTokens } from '../../packages/core/src/theme/tokens.ts'
import {
	BIN as MIGRATE_WP_BIN,
	COMMANDS as MIGRATE_WP_COMMANDS,
	OPTION_DESCRIPTIONS as MIGRATE_WP_OPTION_DESCRIPTIONS,
} from '../../packages/migrate-wp/src/cli/registry.ts'
import {
	CORE_DIR,
	type ExportEntry,
	extractExportDocs,
	extractMigrateWpSnapshot,
	MIGRATE_WP_DIR,
	type ModuleEntry,
	type Snapshot,
	type Surface,
	SURFACES,
} from './api-surface.ts'

// the API reference of the core: one generated markdown page per surface of the API snapshot, and one
// for the bin of migrate-wp, each name with the description its declaration carries. The names come from the snapshot of the source, never
// from the committed json; `pnpm docs:reference` writes the pages and `pnpm check:api-docs` fails on a
// name without a description or a page that differs from what the generator writes

export const CORE_PACKAGE = 'packages/core'
export const DOCS_DIR = `${CORE_PACKAGE}/docs`
export const REFERENCE_DIR = `${DOCS_DIR}/reference`
export const CORE_README = `${CORE_PACKAGE}/README.md`

// the documentation files of a package directory; the scripts take another one for their tests
export type DocsPaths = { root: string; docs: string; reference: string; readme: string }

export const docsPaths = (root = CORE_PACKAGE): DocsPaths => ({
	root,
	docs: `${root}/docs`,
	reference: `${root}/docs/reference`,
	readme: `${root}/README.md`,
})
export const GENERATE = 'pnpm docs:reference'

export type Row = {
	name: string
	anchor: string
	cells: string[]
	description: string | undefined
	required: boolean
	// a quoted text, such as a dictionary entry, rendered as written rather than as a sentence
	verbatim?: boolean
}

export type Section = {
	title: string
	// a title that starts with a file path, which the heading sets as code so `<locale>` stays text
	path?: boolean
	description: string | undefined
	required: boolean
	// generated lines between the description and the table
	notes: string[]
	columns: string[]
	rows: Row[]
}

export type Page = {
	surface: Surface
	file: string
	title: string
	intro: string
	sections: Section[]
}

// `--dir <package>` of the docs scripts, the core's package directory by default
export function packageDirArgument(args: readonly string[]): string {
	const index = args.indexOf('--dir')
	if (index === -1) return CORE_PACKAGE
	const dir = args[index + 1]
	if (dir === undefined || dir.startsWith('--')) throw new Error('--dir takes a directory')
	return dir.split(path.sep).join('/').replace(/\/$/, '')
}

// the surfaces the generated pages leave without a page
export const missingPages = (
	pages: readonly Page[],
	surfaces: readonly string[] = SURFACES,
): string[] => surfaces.filter((surface) => !pages.some((page) => page.surface === surface))

// ---------------------------------------------------------------------------------------------------
// text

export const slug = (text: string): string =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')

// a description is written as a sentence in the reference, whatever the case of its source comment
export function sentence(text: string | undefined): string | undefined {
	const trimmed = text?.replace(/\s+/g, ' ').trim()
	if (!trimmed) return undefined
	const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
	return /[.!?)]$/.test(capital) ? capital : `${capital}.`
}

const escapeCell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ')

export const code = (text: string): string => {
	const fence = text.includes('`') ? '``' : '`'
	const pad = fence === '``' ? ' ' : ''
	return `${fence}${pad}${escapeCell(text)}${pad}${fence}`
}

const MAX_VALUE = 48

// a default as JSON, long values cut
export function brief(value: unknown): string {
	const text = JSON.stringify(value, null, 1)
		.replace(/\n\s*/g, ' ')
		.replace(/\[ /g, '[')
		.replace(/ \]/g, ']')
		.replace(/\{ /g, '{')
		.replace(/ \}/g, '}')
	return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE - 1)}…` : text
}

// ---------------------------------------------------------------------------------------------------
// JSON Schema fields

type Json = unknown
type JsonObject = Record<string, Json>

const isObject = (value: Json): value is JsonObject =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const LOCALE_KEYS = '^[a-z]{2,3}$'

// the node and the variants of `anyOf`, `oneOf` and `allOf` under it, depth first
function variants(node: Json): JsonObject[] {
	if (!isObject(node)) return []
	return [
		node,
		...(['anyOf', 'oneOf', 'allOf'] as const).flatMap((key) =>
			Array.isArray(node[key]) ? (node[key] as Json[]).flatMap(variants) : [],
		),
	]
}

// the variants of a node and, for an array, of its items: the shapes a field's value takes
const shapes = (node: Json): JsonObject[] =>
	variants(node).flatMap((variant) => [
		variant,
		...(variant.type === 'array' ? shapes(variant.items) : []),
	])

export function typeOf(node: Json): string {
	if (!isObject(node)) return 'any'
	if ('const' in node) return JSON.stringify(node.const)
	const alternatives = (node.anyOf ?? node.oneOf) as Json[] | undefined
	if (Array.isArray(alternatives)) return [...new Set(alternatives.map(typeOf))].join(' | ')
	const type = node.type
	if (Array.isArray(type)) return type.join(' | ')
	if (type === 'array') {
		// a nonempty tuple (`[first, ...rest]`) carries both; only a closed tuple reads as one
		if (Array.isArray(node.prefixItems) && !isObject(node.items))
			return `[${(node.prefixItems as Json[]).map(typeOf).join(', ')}]`
		const item = typeOf(node.items)
		return item.includes(' ') ? `(${item})[]` : `${item}[]`
	}
	if (type === 'object') {
		if (isObject(node.additionalProperties)) {
			const keys =
				isObject(node.propertyNames) && node.propertyNames.pattern === LOCALE_KEYS
					? 'locale'
					: 'string'
			return `Record<${keys}, ${typeOf(node.additionalProperties)}>`
		}
		return 'object'
	}
	if (typeof type === 'string') return type
	return Array.isArray(node.enum) ? 'string' : 'any'
}

const firstOf = <T>(nodes: JsonObject[], read: (node: JsonObject) => T | undefined) =>
	nodes.map(read).find((value) => value !== undefined)

export const describe = (node: Json): string | undefined =>
	firstOf(shapes(node), (shape) =>
		typeof shape.description === 'string' ? shape.description : undefined,
	)

const enumValues = (node: Json): string[] => [
	...new Set(
		shapes(node).flatMap((shape) =>
			Array.isArray(shape.enum) ? (shape.enum as Json[]).map((value) => String(value)) : [],
		),
	),
]

export type Field = {
	path: string
	depth: number
	required: boolean
	type: string
	default: unknown
	values: string[]
	description: string | undefined
}

// every field of a schema by its dotted path: an array's items and the variants of a union share the
// path of their field, whose types and values are merged across them, and a record's values take `*`,
// listed as a field of their own when they are objects. A field in `collapse` is listed but not entered
export function schemaFields(schema: Json, collapse: ReadonlySet<string> = new Set()): Field[] {
	const fields = new Map<string, { field: Field; nodes: Json[] }>()
	const add = (path: string, node: Json, depth: number, required: boolean) => {
		const known = fields.get(path)
		if (!known) {
			fields.set(path, {
				field: {
					path,
					depth,
					required,
					type: '',
					default: firstOf(shapes(node), (shape) => shape.default),
					values: enumValues(node),
					description: describe(node),
				},
				nodes: [node],
			})
			return
		}
		known.nodes.push(node)
		known.field.required ||= required
		known.field.default ??= firstOf(shapes(node), (shape) => shape.default)
		known.field.values = [...new Set([...known.field.values, ...enumValues(node)])]
		known.field.description ??= describe(node)
	}
	const walk = (node: Json, at: string, depth: number) => {
		for (const shape of shapes(node)) {
			const required = new Set((shape.required as string[] | undefined) ?? [])
			if (isObject(shape.properties))
				for (const [name, child] of Object.entries(shape.properties)) {
					// a field another branch has and this one refuses
					if (
						isObject(child) &&
						isObject(child.not) &&
						Object.keys(child.not).length === 0
					)
						continue
					const field = at === '' ? name : `${at}.${name}`
					add(field, child, depth + 1, required.has(name))
					if (!collapse.has(field)) walk(child, field, depth + 1)
				}
			if (isObject(shape.additionalProperties)) {
				const field = at === '' ? '*' : `${at}.*`
				if (shapes(shape.additionalProperties).some((value) => isObject(value.properties)))
					add(field, shape.additionalProperties, depth + 1, false)
				walk(shape.additionalProperties, field, depth + 1)
			}
		}
	}
	walk(schema, '', 0)
	return [...fields.values()].map(({ field, nodes }) => ({
		...field,
		type: [...new Set(nodes.map(typeOf))].join(' | '),
	}))
}

const FIELD_COLUMNS = ['Type', 'Default', 'Values']

function fieldRow(field: Field, anchorPrefix: string, required: boolean): Row {
	return {
		name: field.path,
		// the entries of a record take `-entry`, which the record's own anchor leaves free
		anchor: slug(`${anchorPrefix} ${field.path.replace(/\*$/, '*entry')}`),
		cells: [
			code(field.type),
			field.default !== undefined
				? code(brief(field.default))
				: field.required
					? 'required'
					: '',
			field.values.map(code).join(', '),
		],
		description: field.description,
		required,
	}
}

// ---------------------------------------------------------------------------------------------------
// surfaces

// the files the core writes: their top-level fields need a description, the rest of their tree is
// the core's to keep. Every other site file is the author's, or the photo matching tool's, described at
// every depth
export const isCoreWritten = (file: string): boolean =>
	file === SITE_LOCK_PATH ||
	file.startsWith('src/generated/') ||
	(file.startsWith('data/') && file !== PHOTO_MATCHES_PATH)

const SITE_YAML = 'site.yaml'

function siteFileSection(file: string, schema: Json, anchorPrefix: string): Section {
	const coreWritten = isCoreWritten(file)
	const collapse = new Set(file === SITE_LOCK_PATH ? ['site'] : [])
	const dictionary = file === SITE_DICTIONARY_PATH ? englishTexts() : {}
	return {
		title: file,
		path: true,
		description: describe(schema),
		required: true,
		notes: [
			coreWritten
				? 'The core writes this file; only its top-level fields are part of what a site reads.'
				: file === PHOTO_MATCHES_PATH
					? 'The photo matching tool writes this file; the core only reads it.'
					: 'The site writes this file.',
			...(file === SITE_LOCK_PATH
				? [
						`\`site\` holds every field of the [\`site.yaml\` reference](site-yaml.md), written out.`,
					]
				: []),
			...(file === SITE_DICTIONARY_PATH
				? [
						'A key takes the text of the locale; the description is the text the core ships in English.',
					]
				: []),
		],
		columns: FIELD_COLUMNS,
		rows: schemaFields(schema, collapse).map((field) =>
			fieldRow(
				{ ...field, description: field.description ?? dictionary[field.path] },
				anchorPrefix,
				!coreWritten || field.depth === 1,
			),
		),
	}
}

function siteFilePages(siteFiles: Record<string, Json>): Page[] {
	const others = Object.entries(siteFiles).filter(([file]) => file !== SITE_YAML)
	return [
		{
			surface: 'site-files',
			file: 'site-yaml.md',
			title: 'site.yaml',
			intro: 'The one config tree of a site, at its root. A field left out takes its default; `astrum-scena config resolve` writes the effective config into `site.lock.yaml`, which the build reads.',
			sections: [siteFileSection(SITE_YAML, siteFiles[SITE_YAML], '')],
		},
		{
			surface: 'site-files',
			file: 'site-files.md',
			title: 'Site files',
			intro: 'Every other file of the site the core reads, keyed by its path from the site root. `site.yaml` has [a page of its own](site-yaml.md).',
			sections: others.map(([file, schema]) => siteFileSection(file, schema, file)),
		},
	]
}

function exportsPage(
	exports: Record<string, Record<string, ExportEntry>>,
	docs: Record<string, Record<string, string | undefined>>,
	manifest: { name: string; exports: Record<string, unknown> },
	entryDescriptions: Readonly<Record<string, string>>,
): Page {
	const keyOf = (specifier: string) =>
		specifier === manifest.name ? '.' : `.${specifier.slice(manifest.name.length)}`
	return {
		surface: 'exports',
		file: 'exports.md',
		title: 'Entry points',
		intro: 'What a site may import from the package, by entry point of its `exports`; anything under `src/` or `dist/` is internal. The ESLint preset `astrumScenaEslint()` reports any other specifier of the package.',
		sections: Object.entries(exports).map(([specifier, members]) => ({
			title: specifier,
			description: entryDescriptions[keyOf(specifier)],
			required: true,
			notes: [],
			columns: ['Kind', 'Declaration'],
			rows: Object.entries(members).map(([name, entry]) => ({
				name,
				// an export's own case: `DeepImportRules` and `deepImportRules` are two names
				anchor: [slug(keyOf(specifier)), name].filter(Boolean).join('-'),
				cells: [entry.kind, code(entry.declaration)],
				description: docs[specifier]?.[name],
				required: true,
			})),
		})),
	}
}

const gateDescription = (gate: Gate): string => {
	const { contract, writer } = CONTRACTS[gate]
	const by = writer === 'owner' ? 'the site owner' : `\`astrum-scena ${writer}\``
	return `Runs the ${gate} gate: ${contract}. The files it pins are written by ${by}.`
}

// the gate a `check <gate>` command runs; a writer of the same name is not one
const gateOf = (command: string): Gate | undefined => {
	const gate = /^check (.+)$/.exec(command)?.[1]
	return gate !== undefined && (GATES as readonly string[]).includes(gate)
		? (gate as Gate)
		: undefined
}

// the commands of a bin and what each of its options means, by the option's name
export type CommandsSource = {
	bin: string
	commands: readonly {
		name: string
		summary: string
		options: readonly string[]
		required?: readonly string[]
	}[]
	descriptions: Readonly<Record<string, string>>
}

type CommandsPage = Pick<Page, 'file' | 'title' | 'intro'> & {
	describe?: (command: string) => string | undefined
}

function commandsPage({ bin, commands, descriptions }: CommandsSource, page: CommandsPage): Page {
	const options = new Map<string, { form: string; commands: string[] }>()
	for (const command of commands)
		for (const option of command.options) {
			const name = optionName(option)
			const known = options.get(name) ?? { form: option, commands: [] }
			known.commands.push(command.name)
			options.set(name, known)
		}
	return {
		surface: 'cli',
		file: page.file,
		title: page.title,
		intro: page.intro,
		sections: [
			{
				title: 'Commands',
				description: undefined,
				required: false,
				notes: [],
				columns: ['Options'],
				rows: commands.map((command) => ({
					name: `${bin} ${command.name}`,
					anchor: slug(command.name),
					cells: [command.options.map(code).join(' ')],
					description: page.describe?.(command.name) ?? command.summary,
					required: true,
				})),
			},
			{
				title: 'Options',
				description:
					'One option takes the same form and meaning in every command that has it; `…` marks one that may be given more than once.',
				required: false,
				notes: [],
				columns: ['Form', 'Commands'],
				rows: [
					...[...options].map(([name, { form, commands: takers }]) => ({
						name,
						anchor: `option-${slug(name)}`,
						cells: [
							code(form),
							takers.length === commands.length ? 'every command' : takers.join(', '),
						],
						description: descriptions[name],
						required: true,
					})),
					{
						name: '--help',
						anchor: 'option-help',
						cells: [code('--help'), 'every command'],
						description: descriptions['--help'],
						required: true,
					},
				],
			},
		],
	}
}

const cliPage = (bin: string): Page =>
	commandsPage(
		{ bin, commands: COMMANDS, descriptions: OPTION_DESCRIPTIONS },
		{
			file: 'cli.md',
			title: 'Commands',
			intro: `The \`${bin}\` bin of the package; a site runs it with \`pnpm exec ${bin} <command>\` or from its package scripts. Every command works on one site, whose root \`--root <dir>\` names. An unknown command exits with 2 and the list of commands, an unknown option with 2 and the options of its command.`,
			describe: (command) => {
				const gate = gateOf(command)
				return gate ? gateDescription(gate) : undefined
			},
		},
	)

export const MIGRATE_WP_CLI: CommandsSource = {
	bin: MIGRATE_WP_BIN,
	commands: MIGRATE_WP_COMMANDS,
	descriptions: MIGRATE_WP_OPTION_DESCRIPTIONS,
}

export const MIGRATE_WP_PAGE = 'migrate-wp-cli.md'

export const migrateWpCliPage = (source: CommandsSource = MIGRATE_WP_CLI): Page =>
	commandsPage(source, {
		file: MIGRATE_WP_PAGE,
		title: 'Migration commands',
		intro: `The \`${source.bin}\` bin of the package \`@picasso-ai/astrum-scena-migrate-wp\`, which a site installs for its WordPress migration only; a site runs it with \`pnpm exec ${source.bin} <command>\`. Every command works on one site, whose root \`--root <dir>\` names; the commands that read migration data take it from \`migration.dataDir\` and write into \`migration.reportsDir\`. An unknown command or option exits with 2 and the usage, a failed command with 1.`,
	})

// the lines of a cli snapshot the page of a bin covers: a mismatch is a bug of the generator
const commandLines = ({ bin, commands }: CommandsSource): string[] =>
	[
		`${bin} --help`,
		...commands.flatMap(({ name, options, required = [] }) => [
			`${bin} ${name}`,
			...options.map(
				(option) =>
					`${bin} ${name} ${option}${required.includes(optionName(option)) ? ' (required)' : ''}`,
			),
		]),
	].sort()

// the options a description names that no command of the bin takes
const unusedDescriptions = ({ commands, descriptions }: CommandsSource): string[] => {
	const used = new Set(['--help', ...commands.flatMap(({ options }) => options.map(optionName))])
	return Object.keys(descriptions).filter((name) => !used.has(name))
}

function mdxPage(components: Record<string, Json>): Page {
	return {
		surface: 'mdx-components',
		file: 'mdx-components.md',
		title: 'MDX components',
		intro: 'The global components an `.mdx` document of the site uses without an import, with their props; an unknown prop or value fails the build. The types of the props come from `@picasso-ai/astrum-scena/mdx`.',
		sections: Object.entries(components).map(([name, schema]) => ({
			title: name,
			description: describe(schema),
			required: true,
			notes: [],
			columns: FIELD_COLUMNS,
			rows: schemaFields(schema).map((field) => fieldRow(field, name, true)),
		})),
	}
}

function directivesPage(
	attributes: Readonly<Record<string, Readonly<Record<string, DirectiveAttribute>>>>,
	descriptions: Readonly<Record<string, string>>,
): Page {
	return {
		surface: 'directives',
		file: 'directives.md',
		title: 'Markdown directives',
		intro: 'The container directives a `.md` or `.mdx` document writes as `:::name{attributes} … :::`. An unknown attribute or value fails the build instead of falling back to a default.',
		sections: Object.entries(attributes).map(([directive, spec]) => ({
			title: `:::${directive}`,
			description: descriptions[directive],
			required: true,
			notes: [],
			columns: ['Required', 'Values'],
			rows: Object.entries(spec).map(([name, attribute]) => ({
				name,
				anchor: slug(`${directive} ${name}`),
				cells: [
					attribute.required ? 'yes' : 'no',
					attribute.values ? [...attribute.values].map(code).join(', ') : '',
				],
				description: attribute.description,
				required: true,
			})),
		})),
	}
}

// --- tokens: each token is described by the one key of the map that covers it

const covers = (key: string, token: string): boolean =>
	key.endsWith('*') ? token.startsWith(key.slice(0, -1)) : key === token

export type TokenCoverage = { described: Map<string, string>; problems: string[] }

export function tokenCoverage(
	tokens: readonly string[],
	descriptions: Readonly<Record<string, string>> = TOKEN_DESCRIPTIONS,
): TokenCoverage {
	const described = new Map<string, string>()
	const problems: string[] = []
	for (const token of tokens) {
		const keys = Object.keys(descriptions).filter((key) => covers(key, token))
		if (keys.length > 1)
			problems.push(`${token} is covered by more than one entry: ${keys.join(', ')}`)
		else if (keys.length === 1) described.set(token, descriptions[keys[0]!]!)
	}
	for (const key of Object.keys(descriptions))
		if (!tokens.some((token) => covers(key, token)))
			problems.push(`the entry ${key} covers no token`)
	return { described, problems }
}

function tokensPage(tokens: Record<string, string>, described: Map<string, string>): Page {
	const generated = new Set(layoutTokens())
	return {
		surface: 'tokens',
		file: 'tokens.md',
		title: 'Theme tokens',
		intro: "The CSS custom properties the core reads and the site's `src/theme/theme.css` defines; the theme may declare no other. The theme defines every `required` and `theme` token, a `theme` one at least once inside `@theme { … }` (a core utility is built on it), and may override an `optional` one, which the core reads with a fallback or Tailwind defines. A `generated` token is a layout token, which `astrum-scena layout-tokens` writes into `src/generated/layout-tokens.css` from `layout` of `site.yaml`; the theme never declares it. Each dimension of `content.taxonomy.dimensions` also requires `--color-dimension-<id>`, the color of its chips. The integration checks the theme against this list whenever the site builds or runs `astro dev`.",
		sections: [
			{
				title: 'Tokens',
				description: undefined,
				required: false,
				notes: [],
				columns: ['Use'],
				rows: Object.entries(tokens).map(([token, use]) => ({
					name: token,
					anchor: slug(token),
					// the layout tokens come from `astrum-scena layout-tokens`, never from the theme
					cells: [generated.has(token) ? 'generated' : use],
					description: described.get(token),
					required: true,
				})),
			},
		],
	}
}

function i18nPage(
	keys: readonly string[],
	english: Readonly<Record<string, string | undefined>>,
): Page {
	const namespaces = new Map<string, string[]>()
	for (const key of keys) {
		const namespace = key.split('.')[0]!
		namespaces.set(namespace, [...(namespaces.get(namespace) ?? []), key])
	}
	return {
		surface: 'i18n',
		file: 'i18n.md',
		title: 'UI texts',
		intro: 'The keys of the core dictionaries and of its modules, with the text the core ships in English. A site overrides any of them in `src/i18n/<locale>.yaml` (see the [site files](site-files.md)); a key of a module only while the module is enabled. A locale of `content.locales` the core has no text for takes its name, `language.<code>`, from every dictionary of the site.',
		sections: [...namespaces].map(([namespace, names]) => ({
			title: namespace,
			description: undefined,
			required: false,
			notes: [],
			columns: [],
			rows: names.map((key) => ({
				name: key,
				anchor: slug(key),
				cells: [],
				description: english[key],
				required: true,
				verbatim: true,
			})),
		})),
	}
}

function envPage(names: readonly string[]): Page {
	const declared = CONSUMER_ENV as Readonly<Record<string, { description: string }>>
	return {
		surface: 'env',
		file: 'env.md',
		title: 'Environment variables',
		intro: 'The variables a site sets in its build, its Cloudflare Pages environment or its gitignored `.env`; the core reads no other public one. `.env.example`, which `astrum-scena init` writes, lists them without values.',
		sections: [
			{
				title: 'Variables',
				description: undefined,
				required: false,
				notes: [],
				columns: [],
				rows: names.map((name) => ({
					name,
					anchor: slug(name),
					cells: [],
					description: declared[name]?.description,
					required: true,
				})),
			},
		],
	}
}

const propsType = (point: string): string =>
	`${point.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase())}ReplacementProps`

function replacementPointsPage(
	points: readonly string[],
	descriptions: Readonly<Record<string, string>>,
): Page {
	return {
		surface: 'replacement-points',
		file: 'replacement-points.md',
		title: 'Replacement points',
		intro: 'The visual parts a site replaces with `src/overrides/<point>.astro`. The core renders that component in place of its own part and keeps the element around it, its links, labels, classes and scripts; a file for an unknown point, or anything but an `.astro` component in `src/overrides/`, fails the build. The props types come from the package root.',
		sections: [
			{
				title: 'Points',
				description: undefined,
				required: false,
				notes: [],
				columns: ['File', 'Props'],
				rows: points.map((point) => ({
					name: point,
					anchor: slug(point),
					cells: [code(`src/overrides/${point}.astro`), code(propsType(point))],
					description: descriptions[point],
					required: true,
				})),
			},
		],
	}
}

const list = (values: readonly string[]): string =>
	values.length === 0 ? 'none' : values.map(code).join(', ')

function modulesPage(modules: Record<string, ModuleEntry>, configs: Record<string, Json>): Page {
	return {
		surface: 'modules',
		file: 'modules.md',
		title: 'Modules',
		intro: 'The optional features of the core. A site enables one with its section `modules.<id>` of `site.yaml` (`{}` takes every default); a module left out builds no route, collection, menu segment, sitemap entry or text.',
		sections: Object.entries(modules).map(([id, module]) => ({
			title: id,
			description: describe(configs[id]),
			required: true,
			notes: [
				`- Collections: ${Object.entries(module.collections)
					.map(
						([name, { source, versions }]) =>
							`${code(name)} from ${code(source)} (versions ${versions.join(', ')})`,
					)
					.join('; ')}`,
				`- Route segments: ${list(module.segments)}; menu segments: ${list(module.menu)}`,
				`- Dictionary namespace: ${code(`${module.namespace}.*`)}`,
				`- MDX components: ${list(module.mdx)}; directives: ${list(module.directives)}`,
				`- Tokens its styles read: ${list(module.tokens)}`,
				`- Depends on: ${list(module.dependsOn)}; \`moreDocs\` kinds: ${list(module.moreDocsKinds)}`,
				'',
				`The settings of \`modules.${id}\`:`,
			],
			columns: FIELD_COLUMNS,
			rows: schemaFields(configs[id]).map((field) =>
				fieldRow({ ...field, path: `modules.${id}.${field.path}` }, '', true),
			),
		})),
	}
}

// ---------------------------------------------------------------------------------------------------
// the reference

type Manifest = { name: string; bin?: Record<string, string>; exports: Record<string, unknown> }

export type Reference = { pages: Page[]; problems: string[] }

export function collectReference(
	snapshot: Snapshot,
	coreDir = CORE_DIR,
	migrateWpDir = MIGRATE_WP_DIR,
): Reference {
	const manifest = JSON.parse(
		readFileSync(path.join(coreDir, 'package.json'), 'utf8'),
	) as Manifest
	const bin = Object.keys(manifest.bin ?? {})[0] ?? ''
	const problems: string[] = []

	const exports = snapshot.exports as Record<string, Record<string, ExportEntry>>
	for (const key of Object.keys(manifest.exports))
		if (!Object.hasOwn(ENTRY_POINT_DESCRIPTIONS, key))
			problems.push(`exports: entry point ${key} has no entry in src/entry-points.ts`)
	for (const key of Object.keys(ENTRY_POINT_DESCRIPTIONS))
		if (!Object.hasOwn(manifest.exports, key))
			problems.push(
				`exports: src/entry-points.ts describes ${key}, which package.json does not export`,
			)

	const core = { bin, commands: COMMANDS, descriptions: OPTION_DESCRIPTIONS }
	if (JSON.stringify(commandLines(core)) !== JSON.stringify(snapshot.cli))
		throw new Error(
			'the cli page does not cover the cli snapshot: the generator is out of date',
		)
	for (const name of unusedDescriptions(core))
		problems.push(`cli: OPTION_DESCRIPTIONS describes ${name}, which no command takes`)
	if (
		JSON.stringify(commandLines(MIGRATE_WP_CLI)) !==
		JSON.stringify(extractMigrateWpSnapshot(migrateWpDir).cli)
	)
		throw new Error(
			'the migrate-wp cli page does not cover its cli snapshot: the generator is out of date',
		)
	for (const name of unusedDescriptions(MIGRATE_WP_CLI))
		problems.push(
			`migrate-wp cli: OPTION_DESCRIPTIONS describes ${name}, which no command takes`,
		)

	const tokens = snapshot.tokens as Record<string, string>
	const coverage = tokenCoverage(Object.keys(tokens))
	problems.push(...coverage.problems.map((problem) => `tokens: ${problem}`))

	const modules = snapshot.modules as Record<string, ModuleEntry>
	const configs = Object.fromEntries(
		Object.entries(modules).map(([id, module]) => [id, module.config]),
	)

	const pages = [
		exportsPage(exports, extractExportDocs(coreDir), manifest, ENTRY_POINT_DESCRIPTIONS),
		cliPage(bin),
		migrateWpCliPage(),
		...siteFilePages(snapshot['site-files'] as Record<string, Json>),
		mdxPage(snapshot['mdx-components'] as Record<string, Json>),
		directivesPage(
			DIRECTIVE_ATTRIBUTES,
			DIRECTIVE_DESCRIPTIONS as Record<DirectiveName, string>,
		),
		tokensPage(tokens, coverage.described),
		i18nPage(snapshot.i18n as string[], englishTexts()),
		envPage(snapshot.env as string[]),
		replacementPointsPage(
			snapshot['replacement-points'] as string[],
			POINTS as Record<ReplacementPoint, string>,
		),
		modulesPage(modules, configs),
	]
	return { pages, problems }
}

// ---------------------------------------------------------------------------------------------------
// rendering

export const GENERATED_NOTICE = `<!-- generated by ${GENERATE} from the core's sources; do not edit -->`

function renderSection(section: Section, nameColumn: string): string[] {
	const header = [nameColumn, ...section.columns, 'Description']
	const description = sentence(section.description)
	return [
		`## ${section.path ? section.title.replace(/^(\S+)/, '`$1`') : section.title}`,
		'',
		...(description ? [description, ''] : []),
		...(section.notes.length > 0 ? [...section.notes, ''] : []),
		...(section.rows.length === 0
			? []
			: [
					`| ${header.join(' | ')} |`,
					`| ${header.map(() => '---').join(' | ')} |`,
					...section.rows.map(
						(row) =>
							`| <a id="${row.anchor}"></a>${code(row.name)} | ${[...row.cells, escapeCell((row.verbatim ? row.description : sentence(row.description)) ?? '')].join(' | ')} |`,
					),
					'',
				]),
	]
}

const NAME_COLUMNS: Partial<Record<Surface, string>> = {
	exports: 'Export',
	cli: 'Name',
	'site-files': 'Field',
	'mdx-components': 'Prop',
	directives: 'Attribute',
	tokens: 'Token',
	i18n: 'Key',
	env: 'Variable',
	'replacement-points': 'Point',
	modules: 'Setting',
}

export function renderPage(page: Page): string {
	const anchors = new Set<string>()
	for (const row of page.sections.flatMap((section) => section.rows)) {
		if (anchors.has(row.anchor))
			throw new Error(`${page.file}: two names take the anchor #${row.anchor}`)
		anchors.add(row.anchor)
	}
	return [
		GENERATED_NOTICE,
		'',
		`# ${page.title}`,
		'',
		page.intro,
		'',
		...page.sections.flatMap((section) =>
			renderSection(section, NAME_COLUMNS[page.surface] ?? 'Name'),
		),
	].join('\n')
}

type Prettier = {
	format(source: string, options: object): Promise<string>
	resolveConfig(file: string): Promise<object | null>
}

// formatted with the repository's Prettier config, the core's preset, so `pnpm format:check` agrees
export async function formatMarkdown(markdown: string, file: string): Promise<string> {
	const prettier = (await import('prettier')) as unknown as Prettier
	const config = (await prettier.resolveConfig(file)) ?? {}
	return prettier.format(markdown, { ...config, filepath: file })
}

// the generated files by their path from the repository root
export async function generateReference(
	reference: Reference,
	dir = REFERENCE_DIR,
): Promise<Map<string, string>> {
	const files = new Map<string, string>()
	for (const page of reference.pages) {
		const file = `${dir}/${page.file}`
		files.set(file, await formatMarkdown(renderPage(page), path.resolve(file)))
	}
	return files
}

// ---------------------------------------------------------------------------------------------------
// checks

export type Missing = { surface: Surface; page: string; name: string }

// every name that needs a description and has none, sections included
export const missingDescriptions = (pages: readonly Page[]): Missing[] =>
	pages.flatMap((page) =>
		page.sections.flatMap((section) => [
			...(section.required && !section.description?.trim()
				? [{ surface: page.surface, page: page.file, name: section.title }]
				: []),
			...section.rows
				.filter((row) => row.required && !row.description?.trim())
				.map((row) => ({
					surface: page.surface,
					page: page.file,
					name:
						section.rows.length > 0 && page.sections.length > 1
							? `${section.title}: ${row.name}`
							: row.name,
				})),
		]),
	)

// the names each surface's pages list, sections included
export const namesPerSurface = (pages: readonly Page[]): Record<string, number> => {
	const counts: Record<string, number> = {}
	for (const page of pages)
		counts[page.surface] =
			(counts[page.surface] ?? 0) +
			page.sections.reduce(
				(sum, section) => sum + section.rows.length + (section.required ? 1 : 0),
				0,
			)
	return counts
}

// a generated file that differs from the one on disk, and a file in the directory the generator does
// not write
export function staleFiles(
	generated: ReadonlyMap<string, string>,
	read: (file: string) => string | undefined,
	present: readonly string[],
): string[] {
	return [
		...[...generated].filter(([file, text]) => read(file) !== text).map(([file]) => file),
		...present.filter((file) => !generated.has(file)),
	]
}

// the README is the package's storefront: what the core is, how to install it, a minimal example and
// links; reference sections live in docs/
export const README_HEADINGS = [
	'Installation',
	'A minimal site',
	'Documentation',
	'Versions and upgrades',
	'License',
]

export const readmeHeadingProblems = (readme: string, file = CORE_README): string[] =>
	unfenced(readme)
		.map((line) => /^## (.+)$/.exec(line)?.[1]?.trim())
		.filter(
			(heading): heading is string =>
				heading !== undefined && !README_HEADINGS.includes(heading),
		)
		.map(
			(heading) =>
				`${file}: section "## ${heading}" belongs in the docs; the README allows ${README_HEADINGS.map((allowed) => `"${allowed}"`).join(', ')}`,
		)

// lines outside code fences
function unfenced(markdown: string): string[] {
	let fenced = false
	return markdown.split(/\r?\n/).filter((line) => {
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced
			return false
		}
		return !fenced
	})
}

// GitHub's heading anchors: lowercase, punctuation dropped, spaces to hyphens, a repeat numbered
export function anchorsOf(markdown: string): Set<string> {
	const anchors = new Set<string>()
	const seen = new Map<string, number>()
	for (const line of unfenced(markdown)) {
		for (const [, id] of line.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) anchors.add(id!)
		const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1]
		if (heading === undefined) continue
		// a tag outside a code span is markup GitHub drops; inside one it is text
		const text = heading
			.split('`')
			.map((part, index) => (index % 2 === 0 ? part.replace(/<[^>]+>/g, '') : part))
			.join('')
			.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
			.toLowerCase()
			.replace(/[^\p{L}\p{N}\s_-]/gu, '')
			.replace(/\s/g, '-')
		const count = seen.get(text) ?? 0
		seen.set(text, count + 1)
		anchors.add(count === 0 ? text : `${text}-${count}`)
	}
	return anchors
}

const LINK = /!?\[(?:[^\]\\]|\\.)*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g

// the relative links of a markdown file: each must reach a file inside the package, which is all a
// site has in `node_modules`, and a fragment an anchor of it
export function linkProblems(
	file: string,
	markdown: string,
	read: (file: string) => string | undefined,
	root = CORE_PACKAGE,
): string[] {
	const problems: string[] = []
	for (const line of unfenced(markdown)) {
		const text = line.replace(/`[^`]*`/g, '')
		for (const [, target] of text.matchAll(LINK)) {
			if (/^[a-z][a-z0-9+.-]*:/i.test(target!)) continue
			const [pathPart, fragment] = target!.split('#', 2) as [string, string | undefined]
			const resolved =
				pathPart === ''
					? file
					: path.posix.normalize(
							path.posix.join(path.posix.dirname(file), decodeURI(pathPart)),
						)
			if (!resolved.startsWith(`${path.posix.normalize(root)}/`)) {
				problems.push(`${file}: ${target} leaves ${root} (${resolved}); link it by URL`)
				continue
			}
			const content = read(resolved)
			if (content === undefined) {
				problems.push(`${file}: ${target} does not resolve (${resolved})`)
				continue
			}
			if (
				fragment !== undefined &&
				resolved.endsWith('.md') &&
				!anchorsOf(content).has(fragment)
			)
				problems.push(`${file}: ${target} names no anchor of ${resolved}`)
		}
	}
	return problems
}
