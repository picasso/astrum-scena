import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'eslint/config'
import astro from 'eslint-plugin-astro'
import checkFile from 'eslint-plugin-check-file'

import {
	astrumScenaEslint,
	astrumScenaStyle,
	deepImportRules,
	enumDeclaration,
} from './packages/core/src/eslint.ts'

const CORE = 'packages/core/src'
const SITE = 'demo'
const MIGRATE_WP = 'packages/migrate-wp'

const scriptsImport = {
	regex: '(^|/)scripts/',
	message: 'The core must not import scripts/; move the shared code into the core lib.',
}
// the CLI is a Node entry point over the core; the integration, routes and components never load it
const cliImport = {
	regex: '(^|/)cli(/|$)',
	message:
		'Only src/cli and the migration entry import src/cli: the integration and its modules never load the CLI.',
}
const siteConfigImport = {
	regex: '(^|/)config/site(\\.(ts|mts|cts|js|mjs|cjs))?$',
	message:
		'lib takes the site config as an argument; only routes and components import the site singleton.',
}
const libImport = {
	regex: '(^|/)lib/',
	message: 'config must not import lib: lib depends on the config schemas, never the reverse.',
}
const componentsImport = {
	regex: '(^|/)components/',
	message:
		'lib must not import components: move the shared module into lib and import it from the component.',
}
// dynamic import() is not an import, so no-restricted-imports misses it; the same boundaries are
// restated as no-restricted-syntax selectors. Any path piece inside the source counts, so
// concatenated and template sources are caught too
const dynamicImport = (pattern, message) => [
	{ selector: `ImportExpression Literal[value=${pattern}]`, message },
	{ selector: `ImportExpression TemplateElement[value.cooked=${pattern}]`, message },
]
// the locale set and its roles come from site.yaml `content`, and locale metadata from its effective
// `content.catalog` in the lock
const localeLiterals = [
	{
		selector:
			':matches(Literal[value=/^(en|ru)$/], TemplateLiteral[expressions.length=0] > TemplateElement[value.cooked=/^(en|ru)$/])',
		message:
			'Do not hardcode a locale: take it from site.yaml `content` (locales, referenceLocale, defaultLocale()) or its `content.catalog`.',
	},
	// a record keyed or read by a fixed locale is a text of a two-locale site: localized data holds
	// exactly `content.locales`, and locale metadata lives in `content.catalog`
	{
		selector:
			':matches(Property > Identifier.key[name=/^(en|ru)$/], Property > Literal.key[value=/^(en|ru)$/], MemberExpression[computed=false] > Identifier.property[name=/^(en|ru)$/])',
		message:
			'Do not key or read a record by a fixed locale: index it by a locale of site.yaml `content`, or put locale metadata into `content.catalog`.',
	},
]
// the core's default catalog is only what resolve merges the site's `content.catalog` into; code
// outside the config layer reads the effective catalog, so a site's override reaches every consumer;
// a member read catches the namespace import (`locales.DEFAULT_LOCALE_CATALOG`)
const CATALOG_NAMES = '/^(DEFAULT_LOCALE_CATALOG|LOCALE_CATALOG|SUPPORTED_LOCALES)$/'
const catalogImport = {
	selector: `:matches(ImportSpecifier[imported.name=${CATALOG_NAMES}], MemberExpression[computed=false] > Identifier.property[name=${CATALOG_NAMES}])`,
	message:
		"Do not import the core's default locale catalog: read the effective `content.catalog` of the site config.",
}

// the taxonomy enumerations (album categories, place and tag kinds) come from site.yaml
// `content.taxonomy`, whose defaults only the config layer declares
const TAXONOMY_DEFAULTS =
	'/^(series|places|country|region|locality|subject|condition|motif|moment|technique)$/'
// code outside the config layer reads the effective lists, never the defaults; a member read catches
// the namespace import (`taxonomy.DEFAULT_TAXONOMY`)
const taxonomyBans = [
	{
		selector: `:matches(Literal[value=${TAXONOMY_DEFAULTS}], TemplateLiteral[expressions.length=0] > TemplateElement[value.cooked=${TAXONOMY_DEFAULTS}])`,
		message:
			'Do not hardcode a taxonomy enumeration value: take the lists from site.yaml `content.taxonomy`.',
	},
	{
		selector:
			':matches(ImportSpecifier[imported.name=DEFAULT_TAXONOMY], MemberExpression[computed=false] > Identifier.property[name=DEFAULT_TAXONOMY])',
		message:
			"Do not import the core's default taxonomy: read the effective `content.taxonomy` of the site config.",
	},
]

// the derivative engine runs on sharp at prepare time; reached from runtime code, even through
// another lib module, it would pull sharp into the site build. `lib/images/build` is the core's only
// `build` directory, so any `build` segment names it, whatever `./` pieces surround it. The CLI runs
// at prepare time too, and no runtime module imports it
const imageBuildImport = {
	regex: '(^|/)build(/|$)',
	message:
		'Only lib/images/build itself, the CLI and tests may import lib/images/build: it is prepare-time code on sharp.',
}
const IMAGE_BUILD_EXEMPT = [`${CORE}/lib/images/build/**`, `${CORE}/cli/**`, '**/*.test.{ts,tsx}']

const configLoaderImport = {
	regex: '(^|/)config/loader(\\.(ts|mts|cts|js|mjs|cjs))?$',
	message: 'lib takes the site config as an argument; only tests read it through the loader.',
}

// the pages render on the config astro:config:setup parsed (virtual:astrum-scena/site-config): a module
// they load that read the lock from disk would serve, in `astro dev`, a lock no setup accepted. The
// rule bans the loader and the lock readers of lib/content/files.ts by name; the lock defaults of that
// module's loaders are beyond it, so a runtime caller passes them the site's values itself
const runtimeLoaderImport = {
	regex: '((^|/)config/|^\\./)loader(\\.(ts|mts|cts|js|mjs|cjs))?$',
	message:
		'Pages and the modules they load take the site config from config/site.ts, never the lock on disk.',
}
const LOCK_READERS = '/^(lockedLocales|lockedTaxonomy|lockedModules)$/'
const lockReaders = {
	patterns: [],
	syntax: [
		{
			selector: `:matches(ImportSpecifier[imported.name=${LOCK_READERS}], ExportSpecifier[local.name=${LOCK_READERS}], MemberExpression[computed=false] > Identifier.property[name=${LOCK_READERS}])`,
			message:
				"Pages and the modules they load pass the site config's values, never read them from the lock on disk.",
		},
	],
}

// besides the config layer, the declarations of the dictionaries the core ships: one JSON per
// locale of the default catalog, imported by name
const TAXONOMY_EXEMPT = [`${CORE}/config/**`, '**/*.test.{ts,tsx}', '**/__fixtures__/**']
// the declarations of the shipped dictionaries, exempt from the locale bans only
const LOCALE_DECLARATIONS = [`${CORE}/i18n/dictionaries.ts`, `${CORE}/modules/*/manifest.ts`]
const LOCALE_EXEMPT = [...TAXONOMY_EXEMPT, ...LOCALE_DECLARATIONS]

// adapters may read sources; reusable computations cannot reach these modules at runtime.
const ADAPTERS = [
	'featured',
	'site-files',
	'variant-css',
	'banner/build-data',
	'cards/build-data',
	'content/build-data',
	'portfolio/build-data',
	'content/files',
	'content/localized-glob',
	'content/more-docs/resolve',
	'images/catalog',
	'images/public-config',
	'images/release',
	'images/masters-registry',
	'images/build/config',
	'images/build/watermark-source',
	'portfolio/photo-page',
	'portfolio/footer-promo-build',
	'blocks/gallery/image-sets',
]
const COMPUTATIONS = [
	'commit-message',
	'lighthouse',
	'accepted-findings',
	'banner/select',
	'cards/select',
	...[
		'layout',
		'album-layout',
		'portfolio-layout',
		'publication',
		'surface',
		'sizes',
		'locale',
		'taxonomy',
		'viewer-data',
	].map((name) => `portfolio/${name}`),
	...['geometry', 'source', 'order'].map((name) => `blocks/gallery/${name}`),
]
// a renamed or moved module would silently drop out of its boundary, so a stale name fails the config
const unknownBoundaryModules = [...ADAPTERS, ...COMPUTATIONS].filter(
	(name) => !existsSync(fileURLToPath(new URL(`${CORE}/lib/${name}.ts`, import.meta.url))),
)
if (unknownBoundaryModules.length > 0)
	throw new Error(
		`eslint.config.mjs: no module ${CORE}/lib/<name>.ts for ${unknownBoundaryModules.join(', ')}`,
	)
const ioImport = {
	regex: '^(node:)?fs(/|$)|^astro:content$|^astro/loaders$',
	message:
		'Computations receive data as arguments; filesystem and Astro loaders belong in adapters.',
	allowTypeImports: true,
}
const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const syntaxFor = (restriction) =>
	dynamicImport(`/${restriction.regex.replaceAll('/', '\\/')}/`, restriction.message)
// the site's ban on core internals, from the core's own preset, as a site gets it
const coreImports = deepImportRules()
const NO_EXTRA = { patterns: [], syntax: [] }
// a later object replaces a rule's whole list, so each exemption pair gets an object of its own: the
// last one matching a file carries every restriction that applies to it. `extra` carries prebuilt
// restrictions whose import patterns and selectors are already paired
const boundaries = (files, patterns, extra = NO_EXTRA) => {
	const rulesFor = (restrictions) => {
		const imports = [...restrictions, ...extra.patterns]
		return {
			syntax: [enumDeclaration, ...restrictions.flatMap(syntaxFor), ...extra.syntax],
			imports:
				imports.length > 0
					? { 'no-restricted-imports': ['error', { patterns: imports }] }
					: {},
		}
	}
	const base = rulesFor(patterns)
	const inCore = files.every((file) => file.startsWith(`${CORE}/`))
	const literalBans = inCore
		? [...localeLiterals, catalogImport, ...taxonomyBans]
		: localeLiterals
	const objects = [
		{ files, rules: { ...base.imports, 'no-restricted-syntax': ['error', ...base.syntax] } },
		{
			files,
			ignores: LOCALE_EXEMPT,
			rules: { 'no-restricted-syntax': ['error', ...base.syntax, ...literalBans] },
		},
	]
	if (!inCore) return objects
	const build = rulesFor([...patterns, imageBuildImport])
	return [
		...objects,
		{
			files,
			ignores: IMAGE_BUILD_EXEMPT,
			rules: { ...build.imports, 'no-restricted-syntax': ['error', ...build.syntax] },
		},
		{
			files,
			ignores: [...LOCALE_EXEMPT, ...IMAGE_BUILD_EXEMPT],
			rules: { 'no-restricted-syntax': ['error', ...build.syntax, ...literalBans] },
		},
		// the dictionary declarations of these files (a nested list matches files matching both)
		{
			files: files.flatMap((file) => LOCALE_DECLARATIONS.map((declared) => [file, declared])),
			ignores: [...TAXONOMY_EXEMPT, ...IMAGE_BUILD_EXEMPT],
			rules: { 'no-restricted-syntax': ['error', ...build.syntax, ...taxonomyBans] },
		},
	]
}

export default defineConfig(
	// the recursive `**` keeps the ignores working when paths are passed explicitly, not only on `eslint .`
	{
		ignores: [
			'**/dist/',
			'**/.astro/',
			'**/.cache/',
			'**/playwright-report/',
			'**/test-results/',
			'**/node_modules/',
			'.claude/',
			'.agents/',
			'.cursor/',
			'_bmad/',
			'_bmad-output/',
		],
	},
	// the code style the core gives its sites, with typescript-eslint's recommended rules
	...(await astrumScenaStyle()),
	astro.configs.recommended,
	// the Astro integration entry default-exports
	{ files: [`${CORE}/index.ts`], rules: { 'no-restricted-exports': 'off' } },
	// the workspace holds several tsconfig roots, so typescript-eslint cannot infer which one to use
	{ languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
	{
		files: [`${CORE}/**/*.{ts,tsx,astro}`, `${SITE}/src/**/*.{ts,tsx,astro}`],
		// flat config: the exceptions must live in this same object, since a separate ignores-only block
		// does not turn off a rule already applied here. Bracketed dynamic Astro routes are excluded (a
		// literal `[` in minimatch is `[[]`) in the core's and the site's `src/pages`, in a module's own
		// `pages` and in a site draft's, and so is the core's `404.astro`, a name Astro fixes that starts
		// with a digit; `index.astro` already satisfies KEBAB_CASE.
		ignores: [
			`${CORE}/pages/404.astro`,
			'**/src/pages/**/[[]*].astro',
			'**/src/pages/**/[[]*]/**',
			'**/src/drafts/*/pages/**/[[]*].astro',
			// `*` for the draft's directory misses a route directory named like it (minimatch 10)
			'**/src/drafts/**/pages/**/[[]*]/**',
			`${CORE}/modules/*/pages/**/[[]*].astro`,
			`${CORE}/modules/*/pages/**/[[]*]/**`,
		],
		plugins: { 'check-file': checkFile },
		rules: {
			'check-file/filename-naming-convention': [
				'error',
				{ '**/*.{ts,tsx,astro}': 'KEBAB_CASE' },
				// ui.test.ts and *.en.mdx are checked by the base name before the first dot
				{ ignoreMiddleExtensions: true },
			],
			// a test fixture sits in a `__fixtures__` directory beside its tests, the one name the
			// package's `files` leaves out
			'check-file/folder-naming-convention': [
				'error',
				{ [`${CORE}/**/`]: 'KEBAB_CASE', [`${SITE}/src/**/`]: 'KEBAB_CASE' },
				{ ignoreWords: ['__fixtures__'] },
			],
		},
	},
	...boundaries(['scripts/**'], []),
	// the demo is checked by the preset a site adds; its config also keeps the locale ban
	...astrumScenaEslint({ files: [`${SITE}/**`], syntax: [enumDeclaration] }),
	...boundaries([`${SITE}/astro.config.mjs`], [], coreImports),
	// the migration package reaches the core only through its declared entry points, as a site does
	{
		files: [`${MIGRATE_WP}/**`],
		rules: {
			'no-restricted-imports': ['error', { patterns: coreImports.patterns }],
			'no-restricted-syntax': ['error', enumDeclaration, ...coreImports.syntax],
		},
	},
	// its code takes the locales from the site config, as `site-literals.test.ts` requires: the locale
	// bans hold everywhere but the tests and their fixtures, and `language.ts`, whose script table keys
	// languages by code as common knowledge, not as a site's locales
	{
		files: [`${MIGRATE_WP}/**`],
		ignores: ['**/*.test.{ts,tsx}', '**/__fixtures__/**', `${MIGRATE_WP}/src/language.ts`],
		rules: {
			'no-restricted-syntax': [
				'error',
				enumDeclaration,
				...coreImports.syntax,
				...localeLiterals,
			],
		},
	},
	// e2e expectations come from the demo's config and the core dictionaries, so no e2e file, its
	// unit tests included, names a locale
	{
		files: ['e2e/**', 'playwright.config.ts'],
		rules: {
			'no-restricted-syntax': ['error', enumDeclaration, ...localeLiterals, catalogImport],
		},
	},
	// core files resolve from the package and site files from the site root; only the bin's entry reads
	// the current directory, to resolve `--root` against it
	{
		files: [`${CORE}/**`],
		ignores: [`${CORE}/cli/index.ts`],
		rules: {
			'no-restricted-properties': [
				'error',
				{
					object: 'process',
					property: 'cwd',
					message:
						'Resolve core files from CORE_ROOT and site files from the site root, never from process.cwd().',
				},
			],
		},
	},
	...boundaries([`${CORE}/**`], [scriptsImport, cliImport]),
	...boundaries([`${CORE}/cli/**`], [scriptsImport]),
	// the entry of the migration package, another CLI: it opens the master registry commands to it, and
	// nothing of the integration imports it
	...boundaries([`${CORE}/migration.ts`], [scriptsImport]),
	...boundaries(
		[`${CORE}/lib/**`],
		[scriptsImport, cliImport, siteConfigImport, configLoaderImport, componentsImport],
	),
	...boundaries(
		[`${CORE}/lib/**/*.test.ts`],
		[scriptsImport, cliImport, siteConfigImport, componentsImport],
	),
	...boundaries([`${CORE}/config/**`], [scriptsImport, cliImport, libImport]),
	...boundaries(
		ADAPTERS.map((name) => `${CORE}/lib/${name}.ts`),
		[scriptsImport, cliImport, componentsImport],
	),
	...COMPUTATIONS.flatMap((name) => {
		const adapters = ADAPTERS.flatMap((adapter) => {
			const relative = path.posix.relative(path.posix.dirname(name), adapter)
			return [relative.startsWith('.') ? relative : `./${relative}`, `@/lib/${adapter}`]
		})
		const adapterSuffixes = ADAPTERS.flatMap((adapter) => [
			adapter,
			adapter.split('/').slice(-2).join('/'),
		])
		const adapterImport = {
			regex: `(^(${adapters.map(escaped).join('|')})|(^|/)(${adapterSuffixes.map(escaped).join('|')}))(\\.(ts|mts|cts|js|mjs|cjs))?$`,
			message:
				'Computations must not import IO/Astro adapters; pass their results as arguments.',
			allowTypeImports: true,
		}
		return boundaries(
			[`${CORE}/lib/${name}.ts`],
			[
				scriptsImport,
				cliImport,
				siteConfigImport,
				configLoaderImport,
				componentsImport,
				ioImport,
				adapterImport,
			],
		)
	}),
	// last, so each keeps the restrictions of its directory above
	...boundaries(
		[
			...['pages', 'components', 'layouts', 'i18n'].map((dir) => `${CORE}/${dir}/**`),
			`${CORE}/modules/*/pages/**`,
		],
		[scriptsImport, cliImport, runtimeLoaderImport],
		lockReaders,
	),
	...boundaries(
		[`${CORE}/config/site.ts`, `${CORE}/config/seo.ts`],
		[scriptsImport, cliImport, libImport, runtimeLoaderImport],
		lockReaders,
	),
	...boundaries(
		[`${CORE}/lib/featured.ts`],
		[scriptsImport, cliImport, componentsImport, runtimeLoaderImport],
		lockReaders,
	),
)
