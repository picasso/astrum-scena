import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { loadSiteSection } from '../../config/loader.ts'
import { resolveSiteLock, SITE_LOCK_PATH } from '../../config/lock.ts'
import { loadDrafts } from '../../modules/drafts.ts'
import { THEME_FILE } from '../../theme/tokens.ts'
import { type CliContext, command, label } from '../context.ts'
import { dimensionsProblem, themeTemplate } from './check-theme.ts'

// overwrites the file, so only a site that declared it keeps no values of its own there
export async function themeSync(context: CliContext): Promise<number> {
	// the option is read from the lock: a stale one must not overwrite a theme the owner took back
	const lockPath = path.join(context.root, SITE_LOCK_PATH)
	const expected = resolveSiteLock(context.root, await loadDrafts(context.root))
	if (!existsSync(lockPath) || readFileSync(lockPath, 'utf8') !== expected) {
		context.err(
			`theme sync FAILED — ${SITE_LOCK_PATH} is stale; run ${command(context, 'config resolve')}`,
		)
		return 1
	}
	if (!loadSiteSection(context.root, 'theme').matchCore) {
		context.err(
			`theme sync FAILED — theme.matchCore is off, so ${THEME_FILE} holds the site's own values; turn it on in site.yaml to take the core theme`,
		)
		return 1
	}
	const problem = dimensionsProblem(context)
	if (problem) {
		context.err(`theme sync FAILED — ${problem}`)
		return 1
	}
	const output = path.join(context.root, THEME_FILE)
	const temp = `${output}.tmp`
	mkdirSync(path.dirname(output), { recursive: true })
	writeFileSync(temp, readFileSync(themeTemplate(context), 'utf8'), 'utf8')
	renameSync(temp, output)
	context.out(`theme sync OK: ${label(context, output)}`)
	return 0
}
