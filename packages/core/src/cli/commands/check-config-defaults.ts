import { redundantSiteKeys, SITE_LOCK_PATH } from '../../config/lock.ts'
import { loadDrafts } from '../../modules/drafts.ts'
import { type CliContext, label } from '../context.ts'

// fails on a key of site.yaml whose deletion leaves site.lock.yaml unchanged: it repeats a core
// default and would silently keep the old value once the core changes that default
export async function checkConfigDefaults(context: CliContext): Promise<number> {
	const fail = (message: string): number => {
		context.err(`check config-defaults FAIL: ${message}`)
		return 1
	}
	let redundant: { file: string; keys: string[] }
	try {
		redundant = redundantSiteKeys(context.root, await loadDrafts(context.root))
	} catch (error) {
		return fail((error as Error).message)
	}
	const file = label(context, redundant.file)
	if (redundant.keys.length > 0)
		return fail(
			[
				`${file} repeats the core defaults; delete each key, ${SITE_LOCK_PATH} stays the same:`,
				...redundant.keys.map((key) => `  ${key}`),
			].join('\n'),
		)
	context.out('check config-defaults OK')
	context.out(`  path: ${file}`)
	return 0
}
