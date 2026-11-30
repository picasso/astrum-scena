import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'

// the committed masters of the demo stay small enough to clone: every file under the masters
// directory counts, the parameters and prompts included

export const MASTERS_BUDGET_BYTES = 50 * 1000 * 1000

export type MastersBudget = { total: number; files: number; ok: boolean }

export function measureMasters(directory: string, limit = MASTERS_BUDGET_BYTES): MastersBudget {
	let total = 0
	let files = 0
	for (const entry of readdirSync(directory, { withFileTypes: true, recursive: true })) {
		if (!entry.isFile()) continue
		total += statSync(path.join(entry.parentPath, entry.name)).size
		files += 1
	}
	return { total, files, ok: total <= limit }
}

export const megabytes = (bytes: number): string => `${(bytes / 1000 / 1000).toFixed(1)} MB`
