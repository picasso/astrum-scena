import { spawnSync } from 'node:child_process'
import {
	appendFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { loadSiteConfig } from '../../config/loader.ts'
import { readOptionalYaml } from '../../config/yaml-file.ts'
import {
	describeFinding,
	findingKey,
	type FindingTheme,
	lighthouseFindings,
	matchingLighthouseFindings,
} from '../../lib/accepted-findings.ts'
import { isFile } from '../../lib/built-site/files.ts'
import { pageFile } from '../../lib/built-site/page-budget.ts'
import {
	filterLighthouseReport,
	lhciConfig,
	lhciThemeConfig,
	LIGHTHOUSE_OUTPUT_DIR,
	LIGHTHOUSE_PATH,
	LIGHTHOUSE_THEMES,
	type LighthouseConfig,
	type LighthouseFindingHit,
	type LighthouseReport,
	lighthouseShards,
	parseLighthouseConfig,
	reportUrl,
	unacceptedMessage,
} from '../../lib/lighthouse.ts'
import { loadAcceptedFindings } from '../accepted-findings.ts'
import { type CliContext, label, type ProcessRunner, stringOption } from '../context.ts'
import { resolveDist } from './dist-check.ts'

// the lighthouse job of the site's CI: `lighthouse shards` gives its matrix the groups of
// lighthouse.yaml, and `lighthouse run --shard <n>` runs the lhci the core depends on with the config
// the core builds for that group, so the site sets only its URLs and numbers. Accepted findings drop
// out of the accessibility score before assert; a stale record is reported by `lighthouse stale`

export const LHCI_PACKAGE = '@lhci/cli'
export const ACCEPTED_MATCHES_FILE = 'accepted-findings.json'
export const LIGHTHOUSE_ORIGINAL_DIR = `${LIGHTHOUSE_OUTPUT_DIR}/original`

export function loadLighthouseConfig(context: CliContext): LighthouseConfig {
	const raw = readOptionalYaml(context.root, LIGHTHOUSE_PATH)
	if (raw === undefined)
		throw new Error(
			`${label(context, path.join(context.root, LIGHTHOUSE_PATH))} missing; the lighthouse job of the site's CI measures the URL groups it lists against its thresholds`,
		)
	return parseLighthouseConfig(raw)
}

export function lighthouseShardsCommand(context: CliContext): number {
	const shards = JSON.stringify(lighthouseShards(loadLighthouseConfig(context)))
	const output = context.env.GITHUB_OUTPUT
	if (output !== undefined && output !== '') appendFileSync(output, `shards=${shards}\n`)
	context.out(shards)
	return 0
}

// the bin of lhci among the dependencies of the installed core
export function lhciBin(coreRoot: string): string {
	const manifest = createRequire(path.join(coreRoot, 'package.json')).resolve(
		`${LHCI_PACKAGE}/package.json`,
	)
	const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { lhci: string } }
	return path.join(path.dirname(manifest), bin.lhci)
}

const lhciRequire = (coreRoot: string) =>
	createRequire(
		createRequire(path.join(coreRoot, 'package.json')).resolve(`${LHCI_PACKAGE}/package.json`),
	)

// puppeteer-core sits next to lhci; lhci looks it up from its own folder or cwd/node_modules
export function puppeteerCorePath(coreRoot: string): string {
	const require = lhciRequire(coreRoot)
	try {
		return require.resolve('puppeteer-core')
	} catch {
		throw new Error(
			'puppeteer-core is not reachable from @lhci/cli; the theme runs of Lighthouse need it',
		)
	}
}

export function chromePathOf(coreRoot: string): string | undefined {
	try {
		const { Launcher } = lhciRequire(coreRoot)('chrome-launcher') as {
			Launcher: { getInstallations: () => string[] }
		}
		return Launcher.getInstallations()[0]
	} catch {
		return undefined
	}
}

const inherited: ProcessRunner = (command, args, { cwd, env }) =>
	spawnSync(command, args, { cwd, env, stdio: 'inherit' }).status ?? 1

const SHARD = /^[1-9]\d*$/

const LHR_FILE = /^lhr-\d+\.json$/

const ASSERTION_RESULTS_FILE = 'assertion-results.json'

type MatchLog = { matched: string[] }

const outputDir = (root: string) => path.join(root, LIGHTHOUSE_OUTPUT_DIR)

const listLhrs = (directory: string): string[] =>
	existsSync(directory)
		? readdirSync(directory)
				.filter((file) => LHR_FILE.test(file))
				.sort()
		: []

function writePuppeteerScript(root: string, theme: FindingTheme): string {
	// lhci loads the script with path.join(cwd, puppeteerScript), which drops a leading slash
	const relative = path.join(LIGHTHOUSE_OUTPUT_DIR, `theme-${theme}.cjs`)
	mkdirSync(path.join(root, LIGHTHOUSE_OUTPUT_DIR), { recursive: true })
	writeFileSync(
		path.join(root, relative),
		`module.exports = async (browser, context) => {
	const page = await browser.newPage()
	try {
		await page.goto(context.url, { waitUntil: 'domcontentloaded' })
		await page.evaluate((value) => {
			localStorage.setItem('theme', value)
		}, ${JSON.stringify(theme)})
		await page.reload({ waitUntil: 'domcontentloaded' })
		const { mode, shown } = await page.evaluate(() => ({
			mode: document.documentElement.dataset.themeMode,
			shown: document.documentElement.dataset.theme,
		}))
		if (mode !== 'force-dark' && shown !== ${JSON.stringify(theme)})
			throw new Error(\`\${context.url} shows the \${shown} theme after saving ${theme}\`)
	} finally {
		await page.close()
	}
}
`,
	)
	return relative
}

// a force-dark page (home) renders dark whatever theme the pass saved
function renderedTheme(dist: string, url: string, theme: FindingTheme): FindingTheme {
	let file
	try {
		file = path.join(dist, pageFile(new URL(url).pathname))
	} catch {
		return theme
	}
	if (!isFile(file)) return theme
	return /<html[^>]*\sdata-theme-mode="force-dark"/.test(readFileSync(file, 'utf8'))
		? 'dark'
		: theme
}

function mainThemeOf(context: CliContext): FindingTheme {
	try {
		const mode = loadSiteConfig(context.root).theme.default
		return mode === 'light' ? 'light' : 'dark'
	} catch {
		return 'dark'
	}
}

function filterDirectory(
	context: CliContext,
	dist: string,
	theme: FindingTheme,
	pass: string,
	matched: Set<string>,
): LighthouseFindingHit[] {
	const directory = outputDir(context.root)
	const original = path.join(context.root, LIGHTHOUSE_ORIGINAL_DIR, pass)
	mkdirSync(original, { recursive: true })
	const findings = lighthouseFindings(loadAcceptedFindings(context.coreRoot, context.root))
	const unaccepted: LighthouseFindingHit[] = []
	const files = listLhrs(directory)
	if (files.length === 0)
		throw new Error(`lhci collect wrote no reports in ${LIGHTHOUSE_OUTPUT_DIR}`)
	for (const file of files) {
		const source = path.join(directory, file)
		cpSync(source, path.join(original, file))
		const report = JSON.parse(readFileSync(source, 'utf8')) as LighthouseReport
		const filtered = filterLighthouseReport(
			report,
			findings,
			renderedTheme(dist, reportUrl(report), theme),
		)
		writeFileSync(source, `${JSON.stringify(filtered.report)}\n`)
		for (const hit of filtered.accepted)
			for (const record of matchingLighthouseFindings(
				findings,
				hit.audit,
				hit.selector,
				hit.theme,
			))
				matched.add(findingKey(record))
		unaccepted.push(...filtered.unaccepted)
	}
	return unaccepted
}

// a pass keeps its reports and the results of its assert, which the next pass's assert overwrites
function moveLhrs(from: string, to: string): void {
	mkdirSync(to, { recursive: true })
	if (existsSync(path.join(from, ASSERTION_RESULTS_FILE))) {
		cpSync(path.join(from, ASSERTION_RESULTS_FILE), path.join(to, ASSERTION_RESULTS_FILE))
		rmSync(path.join(from, ASSERTION_RESULTS_FILE))
	}
	for (const file of listLhrs(from)) {
		cpSync(path.join(from, file), path.join(to, file))
		rmSync(path.join(from, file))
		const html = file.replace(/\.json$/, '.html')
		if (existsSync(path.join(from, html))) {
			cpSync(path.join(from, html), path.join(to, html))
			rmSync(path.join(from, html))
		}
	}
}

export function lighthouseRun(context: CliContext): number {
	const fail = (message: string): number => {
		context.err(`lighthouse run FAIL: ${message}`)
		return 1
	}
	const config = loadLighthouseConfig(context)
	const shards = lighthouseShards(config)
	const shard = stringOption(context, '--shard')
	if (shard === undefined || !SHARD.test(shard) || !shards.includes(Number(shard)))
		return fail(
			`--shard needs one of the shards of ${LIGHTHOUSE_PATH}: ${shards.join(', ')}${shard === undefined ? '' : `, not ${shard}`}`,
		)
	const resolved = resolveDist(context, 'lighthouse run')
	if (resolved === undefined) return 1
	// lhci would score the 404 page of a path the build lacks
	const absent = config.groups[Number(shard) - 1]!.filter(
		(urlPath) => !isFile(path.join(resolved.dist, pageFile(urlPath))),
	)
	if (absent.length > 0)
		return fail(
			`the build ${resolved.shown} has no page for ${absent.map((urlPath) => `${urlPath} (${pageFile(urlPath)})`).join(', ')} of ${LIGHTHOUSE_PATH}`,
		)
	try {
		loadAcceptedFindings(context.coreRoot, context.root)
		puppeteerCorePath(context.coreRoot)
	} catch (error) {
		return fail((error as Error).message)
	}
	// lhci collect clears only the reports at the top of its folder; a rerun must not show the
	// passes or the match log of an earlier run
	for (const owned of ['main', ...LIGHTHOUSE_THEMES, 'original', ACCEPTED_MATCHES_FILE])
		rmSync(path.join(outputDir(context.root), owned), { recursive: true, force: true })
	const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-lighthouse-'))
	const spawn = context.spawn ?? inherited
	const lhci = lhciBin(context.coreRoot)
	const runLhci = (args: readonly string[]) =>
		spawn(process.execPath, [lhci, ...args], { cwd: context.root, env: context.env })
	const matched = new Set<string>()
	try {
		const file = path.join(scratch, 'lighthouserc.json')
		writeFileSync(
			file,
			JSON.stringify(lhciConfig(config, Number(shard), resolved.dist), null, 2),
		)
		context.out(
			`lighthouse run: shard ${shard} of ${shards.length}, ${config.groups[Number(shard) - 1]!.join(' ')} on ${resolved.shown}`,
		)
		const collected = runLhci(['collect', `--config=${file}`])
		if (collected !== 0) return fail(`lhci exited with ${collected} on shard ${shard}`)
		const mainTheme = mainThemeOf(context)
		let fresh
		try {
			fresh = filterDirectory(context, resolved.dist, mainTheme, 'main', matched)
		} catch (error) {
			return fail((error as Error).message)
		}
		if (fresh.length > 0) {
			for (const hit of fresh) context.err(unacceptedMessage(hit))
			return 1
		}
		const asserted = runLhci(['assert', `--config=${file}`])
		if (asserted !== 0) return fail(`lhci exited with ${asserted} on shard ${shard}`)
		const uploaded = runLhci(['upload', `--config=${file}`])
		if (uploaded !== 0) return fail(`lhci exited with ${uploaded} on shard ${shard}`)
		moveLhrs(outputDir(context.root), path.join(outputDir(context.root), 'main'))

		// a mocked spawn never launches Chrome; looking it up takes seconds on some hosts
		const chromePath = context.spawn === undefined ? chromePathOf(context.coreRoot) : undefined
		for (const theme of LIGHTHOUSE_THEMES) {
			const script = writePuppeteerScript(context.root, theme)
			const themeFile = path.join(scratch, `lighthouserc-${theme}.json`)
			const themeConfig = lhciThemeConfig(
				config,
				Number(shard),
				resolved.dist,
				theme,
				script,
				chromePath,
			)
			writeFileSync(themeFile, JSON.stringify({ ci: themeConfig.ci }, null, 2))
			context.out(`lighthouse run: shard ${shard} accessibility in ${theme}`)
			const themeCollected = runLhci(['collect', `--config=${themeFile}`])
			if (themeCollected !== 0)
				return fail(`lhci exited with ${themeCollected} on shard ${shard}`)
			let themeFresh
			try {
				themeFresh = filterDirectory(context, resolved.dist, theme, theme, matched)
			} catch (error) {
				return fail((error as Error).message)
			}
			if (themeFresh.length > 0) {
				for (const hit of themeFresh) context.err(unacceptedMessage(hit))
				return 1
			}
			const themeAsserted = runLhci(['assert', `--config=${themeFile}`])
			if (themeAsserted !== 0)
				return fail(`lhci exited with ${themeAsserted} on shard ${shard}`)
			moveLhrs(outputDir(context.root), path.join(outputDir(context.root), theme))
		}

		const log: MatchLog = { matched: [...matched].sort() }
		writeFileSync(
			path.join(outputDir(context.root), ACCEPTED_MATCHES_FILE),
			`${JSON.stringify(log, null, 2)}\n`,
		)
		return 0
	} finally {
		rmSync(scratch, { recursive: true, force: true })
	}
}

const warningLine = (context: CliContext, text: string): void => {
	context.err(text)
	if (context.env.GITHUB_ACTIONS === 'true') {
		const data = text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A')
		context.out(`::warning::${data}`)
	} else context.out(`::warning::${text}`)
}

// a record that matched in no shard only warns; the job stays green
export function lighthouseStale(context: CliContext): number {
	const fail = (message: string): number => {
		context.err(`lighthouse stale FAIL: ${message}`)
		return 1
	}
	const reports = stringOption(context, '--reports')
	if (reports === undefined) return fail('--reports needs a directory of the shard artifacts')
	const directory = path.resolve(context.root, reports)
	if (!existsSync(directory)) return fail(`${label(context, directory)} missing`)
	let findings
	try {
		findings = lighthouseFindings(loadAcceptedFindings(context.coreRoot, context.root))
	} catch (error) {
		return fail((error as Error).message)
	}
	const matched = new Set<string>()
	const files = readdirSync(directory, { recursive: true, encoding: 'utf8' }).filter((file) =>
		file.endsWith(ACCEPTED_MATCHES_FILE),
	)
	if (files.length === 0)
		return fail(`${label(context, directory)} has no ${ACCEPTED_MATCHES_FILE}`)
	for (const file of files) {
		const raw = JSON.parse(readFileSync(path.join(directory, file), 'utf8')) as MatchLog
		for (const key of raw.matched ?? []) matched.add(key)
	}
	const stale = findings.filter((finding) => !matched.has(findingKey(finding)))
	for (const finding of stale)
		warningLine(
			context,
			`lighthouse stale: ${describeFinding(finding)} matched no Lighthouse report`,
		)
	context.out(
		`lighthouse stale OK (${findings.length} records, ${stale.length} stale, ${files.length} shards)`,
	)
	return 0
}
