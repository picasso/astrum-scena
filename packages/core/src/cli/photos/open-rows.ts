import { access, constants } from 'node:fs/promises'
import path from 'node:path'

import {
	isLegacyRegistryRow,
	MASTERS_REGISTRY_PATH,
	relativePathSchema,
} from '../../lib/images/masters-registry.ts'
import type { CliContext } from '../context.ts'
import { imagesCacheDir } from '../images/cache-path.ts'
import { FALLBACK_OPTION, resolveFallbackRoot } from '../images/external-roots.ts'
import { withLock } from '../images/locking.ts'
import { assertFallbackRoot, fileUnder } from '../images/source-resolver.ts'
import { editRegistry, readRegistryFile } from './registry-file.ts'
import { replaceFiles } from './replace-files.ts'

// the rows of the photos a migration is going to import, before any master is looked for: `open`, with
// the path of the fallback copy the matching tool compares and `later` is cut from

const ENV_LINE = 'IMAGES_FALLBACK_ROOT=<directory of the fallback copies>'

// what the command line gives a command that adds the rows
export type OpenRowsContext = Pick<CliContext, 'cwd' | 'root' | 'options' | 'env'>

// a photo by its `legacyId`, with the path its file had under the uploads of the old site
export type OpenRowPhoto = { legacyId: string; file: string | null }

// what was added: the number of new rows and of those already there, and the new rows without a
// fallback copy, each with the reason
export type OpenRows = {
	added: number
	kept: number
	withoutFallback: { legacyId: string; reason: string }[]
}

async function requireFallbackRoot(context: OpenRowsContext): Promise<string> {
	const root = resolveFallbackRoot(context)
	if (root === undefined)
		throw new Error(
			`the directory of the fallback copies is not given; pass ${FALLBACK_OPTION} or add this line to .env at the site root:\n  ${ENV_LINE}`,
		)
	try {
		await assertFallbackRoot(root)
	} catch (cause) {
		throw new Error(
			`${(cause as Error).message}; correct the option or this line of .env at the site root:\n  ${ENV_LINE}`,
			{ cause },
		)
	}
	return root
}

async function fallbackOf(
	root: string,
	file: string | null,
): Promise<{ fallback: string } | { reason: string }> {
	if (!file) return { reason: 'the corpus names no file' }
	if (!relativePathSchema.safeParse(file).success)
		return { reason: `"${file}" is not a path the registry takes` }
	const copy = await fileUnder(root, file)
	if (copy === undefined)
		return { reason: `"${file}" is not in the directory of the fallback copies` }
	try {
		await access(copy, constants.R_OK)
	} catch (cause) {
		throw new Error(`fallback copy "${file}" cannot be read; nothing is written`, { cause })
	}
	return { fallback: file }
}

// adds an `open` row to the master registry for each photo without one, in the order given; a row that
// is there already, whatever it says, keeps its bytes, and with nothing to add the file is not written
export async function addOpenRows(
	context: OpenRowsContext,
	photos: readonly OpenRowPhoto[],
): Promise<OpenRows> {
	const { root } = context
	const fallbackRoot = await requireFallbackRoot(context)
	return withLock(imagesCacheDir(root), async () => {
		const registry = await readRegistryFile(root)
		const known = new Set(
			registry.lines.flatMap(({ row }) => (isLegacyRegistryRow(row) ? [row.legacyId] : [])),
		)
		const rows: object[] = []
		const withoutFallback: OpenRows['withoutFallback'] = []
		for (const { legacyId, file } of photos) {
			if (known.has(legacyId)) continue
			known.add(legacyId)
			const found = await fallbackOf(fallbackRoot, file)
			if ('reason' in found) withoutFallback.push({ legacyId, reason: found.reason })
			rows.push({
				legacyId,
				masterFilename: null,
				masterSha256: null,
				status: 'open',
				...('fallback' in found ? { fallback: found.fallback } : {}),
			})
		}
		if (rows.length > 0)
			await replaceFiles([
				{
					file: path.join(root, MASTERS_REGISTRY_PATH),
					content: editRegistry(registry.raw, new Map(), rows),
				},
			])
		return { added: rows.length, kept: photos.length - rows.length, withoutFallback }
	})
}
