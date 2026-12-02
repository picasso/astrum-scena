import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

// the files of a site that build on an entry point of the core: the configs that extend its presets
// and the Pages Function wrappers of its contact handler. `astrum-scena install` writes one only when
// the site has no file of that kind; an existing one is the site's and is never overwritten, and
// install only warns when it does not name the core's entry point

export type PresetConfig = {
	// what the file uses, as the warning names it: a tool's preset or a function of the core
	tool: string
	kind: 'preset' | 'wrapper'
	// the core's entry point the file extends or imports, after the package name
	entry: string
	// the file install writes
	file: string
	// every name the tool reads its config from, the written one among them
	candidates: readonly string[]
	// the key of the site's package.json the tool also reads its config from
	packageKey?: string
	content: (packageName: string) => string
}

const SCRIPT_EXTENSIONS = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts']
// the extensions Cloudflare Pages takes a Function from
const FUNCTION_EXTENSIONS = ['ts', 'js', 'mjs', 'tsx', 'jsx']

export const PRESET_CONFIGS: readonly PresetConfig[] = [
	{
		tool: 'ESLint',
		kind: 'preset',
		entry: 'eslint',
		file: 'eslint.config.mjs',
		candidates: SCRIPT_EXTENSIONS.map((extension) => `eslint.config.${extension}`),
		content: (name) =>
			[
				'import {',
				'\tastrumScenaEslint,',
				'\tastrumScenaStyle,',
				'\tenumDeclaration,',
				`} from '${name}/eslint'`,
				'',
				"// the core's presets: its code style (on typescript-eslint and eslint-plugin-simple-import-sort),",
				'// no inline config comments, and imports of the core only through its entry points',
				'export default [',
				"\t{ ignores: ['dist/', '.astro/'] },",
				'\t...(await astrumScenaStyle()),',
				'\t...astrumScenaEslint({ syntax: [enumDeclaration] }),',
				']',
				'',
			].join('\n'),
	},
	{
		tool: 'Prettier',
		kind: 'preset',
		entry: 'prettier',
		file: 'prettier.config.mjs',
		candidates: [
			...SCRIPT_EXTENSIONS.map((extension) => `prettier.config.${extension}`),
			'.prettierrc',
			...['json', 'json5', 'yaml', 'yml', 'toml', ...SCRIPT_EXTENSIONS].map(
				(extension) => `.prettierrc.${extension}`,
			),
		],
		packageKey: 'prettier',
		content: (name) =>
			[
				`import { astrumScenaPrettier } from '${name}/prettier'`,
				'',
				'export default astrumScenaPrettier',
				'',
			].join('\n'),
	},
	{
		tool: 'TypeScript',
		kind: 'preset',
		entry: 'tsconfig.json',
		file: 'tsconfig.json',
		candidates: ['tsconfig.json'],
		content: (name) =>
			[
				'{',
				`\t"extends": "${name}/tsconfig.json",`,
				'\t"include": [".astro/types.d.ts", "**/*"],',
				'\t"exclude": ["dist"]',
				'}',
				'',
			].join('\n'),
	},
	{
		tool: 'markdownlint',
		kind: 'preset',
		entry: 'markdownlint.json',
		file: '.markdownlint.json',
		candidates: [
			...['json', 'jsonc', 'yaml', 'yml', 'cjs', 'mjs'].map(
				(extension) => `.markdownlint.${extension}`,
			),
			...['jsonc', 'yaml', 'cjs', 'mjs'].map(
				(extension) => `.markdownlint-cli2.${extension}`,
			),
		],
		content: (name) => ['{', `\t"extends": "${name}/markdownlint.json"`, '}', ''].join('\n'),
	},
	{
		tool: 'contact handler',
		kind: 'wrapper',
		entry: 'contact',
		file: 'functions/api/contact.ts',
		// `contact/index.*` serves the same route
		candidates: FUNCTION_EXTENSIONS.flatMap((extension) => [
			`functions/api/contact.${extension}`,
			`functions/api/contact/index.${extension}`,
		]),
		content: (name) =>
			[
				`import { type ContactEnv, handleContact } from '${name}/contact'`,
				'',
				'// the part of the Pages Function context the wrapper reads, without @cloudflare/workers-types',
				'type PagesContext = { request: Request; env: ContactEnv }',
				'',
				'export const onRequestPost = ({ request, env }: PagesContext) => handleContact(request, env)',
				'',
			].join('\n'),
	},
	{
		tool: 'host guard',
		kind: 'wrapper',
		entry: 'contact',
		file: 'functions/api/_middleware.ts',
		candidates: FUNCTION_EXTENSIONS.map(
			(extension) => `functions/api/_middleware.${extension}`,
		),
		content: (name) =>
			[
				`import { guardApiHost } from '${name}/contact'`,
				'',
				'// the part of the Pages Function context the middleware reads, without @cloudflare/workers-types',
				'type PagesContext = { request: Request; next: () => Promise<Response> }',
				'',
				'export const onRequest = ({ request, next }: PagesContext) => guardApiHost(request, next)',
				'',
			].join('\n'),
	},
]

export type ConfigPlan =
	| { config: PresetConfig; action: 'write'; content: string }
	// the site's own configs of the tool that do not name the preset
	| { config: PresetConfig; action: 'keep'; foreign: string[] }

const PACKAGE_FILE = 'package.json'

// the text of each config of the tool the site has, by its file; a config in a key of package.json
// is named by that file
function existingConfigs(root: string, config: PresetConfig): Map<string, string> {
	const found = new Map(
		config.candidates
			.filter((file) => existsSync(path.join(root, file)))
			.map((file) => [file, readFileSync(path.join(root, file), 'utf8')] as const),
	)
	const manifest = path.join(root, PACKAGE_FILE)
	if (config.packageKey !== undefined && existsSync(manifest)) {
		const value = (JSON.parse(readFileSync(manifest, 'utf8')) as Record<string, unknown>)[
			config.packageKey
		]
		if (value !== undefined) found.set(PACKAGE_FILE, JSON.stringify(value))
	}
	return found
}

export function planConfigs(root: string, packageName: string): ConfigPlan[] {
	return PRESET_CONFIGS.map((config): ConfigPlan => {
		const existing = existingConfigs(root, config)
		if (existing.size === 0)
			return { config, action: 'write', content: config.content(packageName) }
		const specifier = `${packageName}/${config.entry}`
		const foreign = [...existing]
			.filter(([, text]) => !text.includes(specifier))
			.map(([file]) => file)
		return { config, action: 'keep', foreign }
	})
}
