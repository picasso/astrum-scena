// what each entry point of the package's `exports` gives a site, for the API reference; a site imports
// the core only through these. `pnpm check:api-docs` fails on an entry point missing here or a key that
// names none. Nothing at run time reads this map
export const ENTRY_POINT_DESCRIPTIONS: Readonly<Record<string, string>> = {
	'.': 'The integration, which a site enables with one `astrumScena()` call in `astro.config.mjs`, and the props types of the replacement points.',
	'./collections':
		'The content collections of the core and of the enabled modules, which `src/content.config.ts` declares with one `defineCoreCollections()` call.',
	'./contact':
		"The contact form handler and the host guard that the site's Cloudflare Pages Functions wrap. Its graph never reaches the integration, Node modules or Astro's virtual modules, so it bundles for the Workers runtime.",
	'./draft':
		"The API of the pages of a site's draft: `DraftPage`, the page in the site's shell, `draftPaths` for its routes, and `draftTranslations`, `draftConfig` and `draftEntries`, which read the draft's texts, its section `drafts.<id>` and its collections, typed from its manifest.",
	'./eslint':
		"The ESLint presets: `astrumScenaEslint()`, which bans imports of the core's internals and inline config comments, and `astrumScenaStyle()`, the code style of the core.",
	'./migration':
		'The API of the WordPress migration package: the loader of the locked site config, the content schemas, the readers and writers of content files, the content integrity check, the legacy-link helpers, the release descriptor and the master registry. Its graph runs in plain Node, outside Vite.',
	'./mdx':
		'Types only: the global MDX components with the types of their props, for the MDX language server.',
	'./prettier':
		"The Prettier config `astrumScenaPrettier`, which leaves the files the core's commands write and its gates compare as they are; `prettier.config.mjs` re-exports or extends it.",
	'./tsconfig.json':
		"Astro's strict TypeScript config with the React JSX settings, for the site's `tsconfig.json` to extend.",
	'./markdownlint.json': "The markdownlint rules, for the site's `.markdownlint.json` to extend.",
}
