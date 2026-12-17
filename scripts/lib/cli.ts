import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// true when the module at `moduleUrl` is the script node was started with, not an import
export function isMain(moduleUrl: string): boolean {
	const entry = process.argv[1]
	return entry !== undefined && moduleUrl === pathToFileURL(entry).href
}

export const git = (...args: string[]): string =>
	execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

// tracked and new non-ignored files, so a gate catches a file before it is committed
export function repositoryFiles(pathspecs: readonly string[] = []): string[] {
	const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard']
	return git(...args, ...(pathspecs.length > 0 ? ['--', ...pathspecs] : []))
		.split('\0')
		.filter(Boolean)
}

// the value after `flag`; undefined without the flag, an error when the value is missing
export function flagValue(argv: readonly string[], flag: string, what: string): string | undefined {
	const index = argv.indexOf(flag)
	if (index === -1) return undefined
	const value = argv[index + 1]
	if (!value || value.startsWith('--')) throw new Error(`${flag} needs ${what}`)
	return value
}

// the text of `file`, undefined when it cannot be read
export function readOptionalText(file: string): string | undefined {
	try {
		return readFileSync(file, 'utf8')
	} catch {
		return undefined
	}
}
