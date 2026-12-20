import { BIN } from '../registry.ts'

// the `commit-msg` hook `astrum-scena install` puts into a site: husky runs `.husky/commit-msg` with the
// message file once its `prepare` script has pointed git's core.hooksPath at `.husky/_`, so the hook
// works only in a site that depends on husky and runs it from `prepare`

export const HOOK_FILE = '.husky/commit-msg'
export const HOOK_COMMAND = `pnpm exec ${BIN} commit-msg --file "$1"`
export const HUSKY = 'husky'
// the range of husky `astrum-scena init` adds to a site
export const HUSKY_RANGE = '^9.1.7'

type SiteManifest = {
	dependencies?: Record<string, string>
	devDependencies?: Record<string, string>
	scripts?: Record<string, string>
}

// what keeps git from running the hook in a site with this package.json (undefined when it has none)
export function huskyGaps(manifestText: string | undefined): string[] {
	const manifest = (manifestText === undefined ? {} : JSON.parse(manifestText)) as SiteManifest
	const gaps: string[] = []
	if (
		manifest.devDependencies?.[HUSKY] === undefined &&
		manifest.dependencies?.[HUSKY] === undefined
	)
		gaps.push(`no ${HUSKY} in devDependencies`)
	if (!/(?:^|[\s;&|])husky(?:$|[\s;&|])/.test(manifest.scripts?.prepare ?? ''))
		gaps.push(`no "prepare" script that runs ${HUSKY}`)
	return gaps
}
