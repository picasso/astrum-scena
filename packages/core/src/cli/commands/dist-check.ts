import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import postcss from 'postcss'

import { loadSiteConfig } from '../../config/loader.ts'
import { hasKeylessForm } from '../../lib/built-site/contact-form.ts'
import { headersViolations } from '../../lib/built-site/headers.ts'
import { imageViolations } from '../../lib/built-site/images.ts'
import {
	budgetTolerance,
	compareBudget,
	missingRoutes,
	PAGE_BUDGET_PATH,
	pageFile,
	readPageBudget,
	unwrittenPages,
} from '../../lib/built-site/page-budget.ts'
import { seoViolations } from '../../lib/built-site/seo.ts'
import { tailwindViolations } from '../../lib/built-site/tailwind.ts'
import {
	distSelectors,
	everyVariantCss,
	expectedVariantCss,
	selectorsOf,
	variantSignatures,
	variantViolations,
} from '../../lib/built-site/variants.ts'
import { loadContentSnapshot } from '../../lib/content/files.ts'
import { siteRoutes } from '../../lib/content/routes.ts'
import { headerSources } from '../../lib/header-sources.ts'
import { loadImagePublicConfig } from '../../lib/images/public-config.ts'
import { getPublishedAlbums } from '../../lib/portfolio/publication.ts'
import {
	buildRedirectRouteSets,
	type RedirectRouteSets,
	REDIRECTS_PATH,
	validateRedirects,
} from '../../lib/redirects/contract.ts'
import { readAlbumLayouts, selectVariantCss } from '../../lib/variant-css.ts'
import { loadDrafts } from '../../modules/drafts.ts'
import { enabledModules } from '../../modules/registry.ts'
import { type CliContext, command, label, stringOption } from '../context.ts'
import { astroStyleBlocks } from '../css-layers.ts'

// the checks of a built site, which the gates cannot run since they go before the build: its search
// artifacts, the CSS variants its config selects, `_headers`, the host of its images, the core's
// classes in its CSS and the weight of its typical pages. Every input comes from the site's config,
// content and page budget; every problem of every check is reported at once

const NAME = 'dist check'
export const DIST_DEFAULT = 'dist'

// the selectors of every stylesheet and Astro file of the core's sources, by path from the core root
export function coreSelectors(coreRoot: string): Map<string, Set<string>> {
	const files = readdirSync(path.join(coreRoot, 'src'), { recursive: true, encoding: 'utf8' })
		.filter((file) => /\.(?:css|astro)$/.test(file))
		.map((file) => path.posix.join('src', file.split(path.sep).join('/')))
		.sort()
	return new Map(
		files.map((file) => {
			const source = readFileSync(path.join(coreRoot, file), 'utf8')
			const roots = file.endsWith('.astro')
				? astroStyleBlocks(file, source).flatMap(({ root }) => (root ? [root] : []))
				: [postcss.parse(source, { from: file })]
			return [file, selectorsOf(roots)]
		}),
	)
}

async function siteContent(root: string, config: ReturnType<typeof loadSiteConfig>) {
	const modules = enabledModules(config)
	const { content } = config
	const snapshot = await loadContentSnapshot(root, modules, content.locales, content.taxonomy)
	return {
		routes: buildRedirectRouteSets(snapshot, config, [...modules, ...(await loadDrafts(root))]),
		// an unlisted album has its page too
		hasAlbumPages: getPublishedAlbums(snapshot.albums).length > 0,
	}
}

// the contract is stricter than Cloudflare, which also serves a 302, a splat or a chain, so a rule that
// breaks it is named and fails nothing
function warnAboutRedirects(context: CliContext, routes: RedirectRouteSets): void {
	const file = path.join(context.root, REDIRECTS_PATH)
	if (!existsSync(file)) return
	for (const violation of validateRedirects(readFileSync(file, 'utf8'), routes))
		context.err(`warn  redirects: ${label(context, file)} ${violation}`)
}

// the build directory `--dist` names, and how the output shows it; undefined, after the failure is
// reported, when the directory is missing
export function resolveDist(
	context: CliContext,
	name: string,
): { dist: string; shown: string } | undefined {
	const dist = path.resolve(context.root, stringOption(context, '--dist') ?? DIST_DEFAULT)
	// a build outside the current directory, such as a scratch one, by its full path
	const shown = path.relative(context.cwd, dist).startsWith('..') ? dist : label(context, dist)
	if (existsSync(dist)) return { dist, shown }
	context.err(`${name} FAIL: ${shown}/ missing; run astro build`)
	return undefined
}

// the command that records the budget of the build this one measured
export const budgetWriteCommand = (context: CliContext): string => {
	const dist = stringOption(context, '--dist')
	return command(context, `dist budget --write${dist === undefined ? '' : ` --dist ${dist}`}`)
}

export const budgetFileMissing = (context: CliContext): string =>
	`${label(context, path.join(context.root, PAGE_BUDGET_PATH))} missing; list the typical pages of the site in it (name and route), build, then run ${budgetWriteCommand(context)}`

// the routes the build lacks and the pages without a recorded budget come first: a page is measured
// only when every page can be
function budgetReport(context: CliContext, dist: string): { problems: string[]; summary?: string } {
	let budget
	try {
		budget = readPageBudget(context.root)
	} catch (error) {
		return { problems: [(error as Error).message] }
	}
	if (budget === undefined) return { problems: [budgetFileMissing(context)] }
	const write = budgetWriteCommand(context)
	const missing = missingRoutes(dist, budget)
	const problems = [
		...missing.map(
			({ name, route }) => `${name} ${route}: the build has no ${pageFile(route)}`,
		),
		...unwrittenPages(budget).map(
			({ name, route }) => `${name} ${route}: no budget recorded; run ${write}`,
		),
	]
	if (problems.length > 0) return { problems }
	let compared
	try {
		compared = compareBudget(dist, budget)
	} catch (error) {
		return { problems: [(error as Error).message] }
	}
	const passed = compared.filter((page) => page.over.length === 0)
	const names = (pages: typeof compared) => pages.map(({ page }) => page.name).join(', ')
	const heavier = passed.filter((page) => page.heavier)
	const lighter = passed.filter((page) => page.lighter && !page.heavier)
	return {
		problems: compared.flatMap(({ over }) => over),
		summary: `budget: ${budget.pages.length} pages within ${PAGE_BUDGET_PATH}${
			heavier.length > 0
				? `; heavier than recorded within the ${budgetTolerance(budget)}% tolerance: ${names(heavier)}`
				: ''
		}${
			lighter.length > 0
				? `; lighter than recorded: ${names(lighter)} (${write} keeps it tight)`
				: ''
		}`,
	}
}

const keylessForms = (dist: string): string[] =>
	readdirSync(dist, { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.html'))
		.filter((file) => hasKeylessForm(readFileSync(path.join(dist, file), 'utf8')))
		.map((file) => file.split(path.sep).join('/'))
		.sort()

function formProblems(context: CliContext, dist: string): string[] {
	const pages = keylessForms(dist)
	if (pages.length === 0) return []
	const problem = `form: ${pages.join(', ')} built without PUBLIC_TURNSTILE_SITE_KEY, so the form rejects every message`
	if (context.options['--require-form-key'] === true) return [problem]
	context.err(`warn  ${problem}`)
	if (context.env.GITHUB_ACTIONS === 'true') context.out(`::warning::${problem}`)
	return []
}

export async function distCheck(context: CliContext): Promise<number> {
	const resolved = resolveDist(context, NAME)
	if (resolved === undefined) return 1
	const { dist, shown } = resolved
	const config = loadSiteConfig(context.root)
	const { origin, addresses, content, seo, images } = config
	const paths = siteRoutes(config)
	const cspSources = headerSources(config, loadImagePublicConfig(context.root).config)
	const { imagesOrigin } = cspSources
	const { routes, hasAlbumPages } = await siteContent(context.root, config)
	const { published, unlisted } = routes
	warnAboutRedirects(context, routes)

	const seoReport = seoViolations(dist, {
		origin,
		locales: content.locales,
		routes: paths,
		published,
		unlisted,
		planned: (addresses.planned ?? []).flatMap((address) =>
			content.locales.map((locale) => paths.template(address, locale)),
		),
		webStatement: images.rights.webStatement,
		...(seo.socialImage === undefined ? {} : { socialImage: seo.socialImage }),
		publicDir: path.join(context.root, 'public'),
	})
	for (const warning of seoReport.warnings) context.err(`warn  seo: ${warning}`)

	const every = everyVariantCss(context.coreRoot)
	const selected = selectVariantCss(config, readAlbumLayouts(context.root))
	const variants = variantViolations({
		shipped: distSelectors(dist),
		every,
		expected: expectedVariantCss(
			context.coreRoot,
			// only an album page brings the layouts into a build. The content says whether there is one: a
			// page missing from dist must not hide the missing CSS
			hasAlbumPages ? selected : { ...selected, 'album-layout': [] },
			every,
		),
		signatures: variantSignatures(coreSelectors(context.coreRoot), every),
	})

	const headers = headersViolations(dist, cspSources)

	const budget = budgetReport(context, dist)

	const problems = [
		...seoReport.violations.map((problem) => `seo: ${problem}`),
		...variants.map((problem) => `variants: ${problem}`),
		...headers.violations.map((problem) => `headers: ${problem}`),
		...imageViolations(dist, {
			origin,
			...(imagesOrigin === undefined ? {} : { imagesOrigin }),
		}).map((problem) => `images: ${problem}`),
		...tailwindViolations(dist).map((problem) => `tailwind: ${problem}`),
		...formProblems(context, dist),
		...budget.problems.map((problem) => `budget: ${problem}`),
	]
	if (problems.length > 0) {
		context.err(`${NAME} FAIL (${shown}, ${problems.length}):`)
		for (const problem of problems) context.err(`  - ${problem}`)
		return 1
	}
	context.out(
		`${NAME} OK (${shown}: ${seoReport.emitted} routes, ${seoReport.indexed} in the sitemap, ${headers.hashes} inline script hashes)`,
	)
	if (budget.summary !== undefined) context.out(`  ${budget.summary}`)
	return 0
}
