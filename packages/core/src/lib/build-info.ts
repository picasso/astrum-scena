import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

// what a build knows about itself, read once in astro:config:setup and handed to the pages through the
// virtual module `virtual:astrum-scena/build-info`

export type BuildInfo = {
	// the commit of the build; undefined outside CI and git
	commit: string | undefined
	coreVersion: string
	// the site's own version; undefined only while nothing shows it
	siteVersion: string | undefined
}

// the invisible label of every page (layouts/html-shell.astro). The `preview` job of the site workflow
// (.github/workflows/site.yml) reads it by this name in the built and in the published page
export const BUILD_META_NAME = 'astrum-scena-build'

const COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/

// the version of the package at `root`, from its package.json
export function readPackageVersion(root: string): string {
	const raw = readFileSync(path.join(root, 'package.json'), 'utf8')
	const { version } = JSON.parse(raw) as { version?: unknown }
	if (typeof version !== 'string' || version.length === 0)
		throw new Error('package.json is missing a string "version"')
	return version
}

const gitCommit = (root: string): string | undefined => {
	try {
		return execFileSync('git', ['rev-parse', 'HEAD'], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
		}).trim()
	} catch {
		return undefined
	}
}

// the commit CI checked out, else the one git has at the site; a build outside both has none
export function buildCommit(
	siteRoot: string,
	env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
	const commit = env.GITHUB_SHA || gitCommit(siteRoot)
	return commit !== undefined && COMMIT.test(commit) ? commit : undefined
}

function siteVersion(siteRoot: string, shown: boolean): string | undefined {
	try {
		return readPackageVersion(siteRoot)
	} catch (error) {
		if (!shown) return undefined
		throw new Error(
			`footer.version of site.yaml shows the site's version from its package.json: ${(error as Error).message}`,
			{ cause: error },
		)
	}
}

export const loadBuildInfo = (options: {
	siteRoot: string
	coreRoot: string
	// whether the footer shows the versions (`footer.version`), which needs the site to have one
	showsVersion: boolean
	env?: Readonly<Record<string, string | undefined>>
}): BuildInfo => ({
	commit: buildCommit(options.siteRoot, options.env),
	coreVersion: readPackageVersion(options.coreRoot),
	siteVersion: siteVersion(options.siteRoot, options.showsVersion),
})
