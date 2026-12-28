import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { BIN } from './cli/registry.ts'
import { DATA_FILE, type MigrationPaths, sitePath } from './paths.ts'
import type { SourceConfig } from './source-config.ts'

// `normalize` records in the corpus manifest a digest of each top-level key of the parsed
// `source.yaml` it reads, so a config edited after the corpus was written is named instead of silently
// leaving the corpus behind it; the parsed value is hashed, so comments and layout never count as a
// change

export const SOURCE_MANIFEST = 'source-manifest.json'

// the keys the corpus depends on. `normalize` gets the config as `NormalizeConfig`, so reading a key
// missing here fails the typecheck; the other keys act on the import alone and are free to change
export const NORMALIZE_KEYS = [
	'language',
	'media',
	'roots',
	'skipPages',
	'tablePrefix',
	'taxonomies',
] as const satisfies readonly (keyof SourceConfig)[]

export type NormalizeConfig = Pick<SourceConfig, (typeof NORMALIZE_KEYS)[number]>

export type SourceConfigDigest = { keys: Record<string, string> }

const stable = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(stable)
	if (value === null || typeof value !== 'object') return value
	return Object.fromEntries(
		Object.keys(value)
			.sort()
			.map((key) => [key, stable((value as Record<string, unknown>)[key])]),
	)
}

const sha256 = (value: unknown): string =>
	createHash('sha256')
		.update(JSON.stringify(stable(value)))
		.digest('hex')

export function sourceConfigDigest(config: NormalizeConfig): SourceConfigDigest {
	return {
		keys: Object.fromEntries(
			NORMALIZE_KEYS.filter((key) => config[key] !== undefined).map((key) => [
				key,
				sha256(config[key]),
			]),
		),
	}
}

// the keys of `normalize` whose value differs, a key present on one side only included; a manifest of
// an earlier version also records the other keys, which are ignored
export function changedSourceKeys(recorded: SourceConfigDigest, config: NormalizeConfig): string[] {
	const current = sourceConfigDigest(config).keys
	return NORMALIZE_KEYS.filter((key) => recorded.keys[key] !== current[key])
}

const recordedDigest = (manifest: unknown): SourceConfigDigest | undefined => {
	const keys = (manifest as { sourceConfig?: { keys?: unknown } } | null)?.sourceConfig?.keys
	if (keys === null || typeof keys !== 'object' || Array.isArray(keys)) return undefined
	return Object.values(keys).every((digest) => typeof digest === 'string')
		? { keys: keys as Record<string, string> }
		: undefined
}

const RENORMALIZE = `run ${BIN} normalize again (with --bootstrap over the existing corpus)`

// fails when the corpus manifest has no digest of the config or the config changed since `normalize`
export async function assertSourceConfigUnchanged(
	root: string,
	paths: MigrationPaths,
	config: NormalizeConfig,
): Promise<void> {
	const file = path.join(paths.legacy, SOURCE_MANIFEST)
	const name = sitePath(root, file)
	let manifest: unknown
	try {
		manifest = JSON.parse(await readFile(file, 'utf8'))
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError))
			throw error
		manifest = undefined
	}
	const recorded = recordedDigest(manifest)
	if (!recorded)
		throw new Error(
			`${name} records no digest of ${DATA_FILE.source}, so the corpus may follow another source config; ${RENORMALIZE}`,
		)
	const changed = changedSourceKeys(recorded, config)
	if (changed.length > 0)
		throw new Error(
			`${DATA_FILE.source} changed since normalize wrote the corpus, in keys: ${changed.join(', ')}; revert them or ${RENORMALIZE}`,
		)
}
