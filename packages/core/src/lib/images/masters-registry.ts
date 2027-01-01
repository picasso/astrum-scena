import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { z } from 'astro/zod'

import { sha256HexSchema } from '../../config/sha256-schema.ts'
import { validate } from '../../config/yaml-file.ts'
import { jsonlFileSchema, parseJsonl } from './jsonl.ts'

// the master registry of a site, one row per master. Only the fields the resolver needs are read; the
// rest pass through the loose schemas. A migrated row is anchored by its `legacyId`; a new master's row
// by the sha256 of its bytes, with `id` (the photo id). The variants are told apart by their keys, so a
// hybrid row that a key-presence guard would misclassify is rejected

// the path of the master registry from the site root
export const MASTERS_REGISTRY_PATH = 'data/images/masters.jsonl'

// what is known of a photo's master. `matched`: the archive version is found; `fallback`: there is none, and
// the fallback copy stays; `later`: the fallback copy stands in until the archive version is found;
// `excluded` and `open`: no master. Rows written before these statuses carry others or none: those, as
// any unknown one, mean the archive version
export const MASTER_STATUSES = ['matched', 'fallback', 'later', 'excluded', 'open'] as const
export type MasterStatus = (typeof MASTER_STATUSES)[number]

const FROM_FALLBACK: readonly string[] = ['fallback', 'later'] satisfies MasterStatus[]
const WITHOUT_MASTER: readonly string[] = ['excluded', 'open'] satisfies MasterStatus[]
// a row of a new master may be empty only under these
const MAY_BE_EMPTY: readonly string[] = ['later', 'excluded', 'open'] satisfies MasterStatus[]

// a file under one of the roots outside the site; no absolute path reaches Git
export const relativePathSchema = z
	.string()
	.min(1)
	.refine(
		(value) =>
			!value.includes('\\') &&
			!/^(?:\/|[A-Za-z]:)/.test(value) &&
			value.split('/').every((segment) => !['', '.', '..'].includes(segment)),
		'must be a path relative to its root, with "/" separators',
	)

const fallbackPathSchema = relativePathSchema.nullable().optional().meta({
	description:
		'The path of the fallback copy under the fallback root, read for the statuses `fallback` and `later`.',
})

export const legacyRegistryRowSchema = z
	.looseObject({
		legacyId: z.string().min(1),
		masterFilename: z.string().min(1).nullable(),
		masterSha256: sha256HexSchema.nullable(),
		status: z.string().min(1),
		fallback: fallbackPathSchema,
	})
	.refine((row) => !('id' in row), {
		message: 'legacy registry row must not carry an `id` field',
	})

export const newRegistryRowSchema = z
	.looseObject({
		id: z.string().min(1),
		masterFilename: z.string().min(1).nullable(),
		masterSha256: sha256HexSchema.nullable(),
		status: z.string().min(1).optional(),
		fallback: fallbackPathSchema,
	})
	.refine((row) => !('legacyId' in row), {
		message: 'new registry row must not carry a `legacyId` field',
	})
	.refine(
		(row) =>
			(row.masterFilename !== null && row.masterSha256 !== null) ||
			(row.status !== undefined && MAY_BE_EMPTY.includes(row.status)),
		{
			message:
				'new registry row needs `masterFilename` and `masterSha256` unless its status is `later`, `excluded` or `open`',
		},
	)

export const registryRowSchema = z.union([legacyRegistryRowSchema, newRegistryRowSchema])

export const mastersRegistryFileSchema = jsonlFileSchema(registryRowSchema).meta({
	description:
		'The registry of the photo masters, one row per master: a migrated one by its `legacyId`, a new one by the sha256 of its bytes. The image commands write it.',
})

// a row of the master registry, of a migrated master or a new one
export type RegistryRow = z.infer<typeof registryRowSchema>
// a row of a migrated master, anchored by its `legacyId`
export type LegacyRegistryRow = z.infer<typeof legacyRegistryRowSchema>

// whether a registry row is of a migrated master
export const isLegacyRegistryRow = (row: RegistryRow): row is LegacyRegistryRow => 'legacyId' in row

// the file a row is cut from: a master of the archive or a fallback copy
export type MasterSource =
	| { from: 'archive'; masterFilename: string; masterSha256: string }
	| { from: 'fallback'; fallback: string; masterSha256: string }

// where the bytes of a row come from; undefined when the row has no master
export function masterSourceOf(row: RegistryRow): MasterSource | undefined {
	const { masterFilename, masterSha256, fallback } = row
	const status = row.status ?? ''
	if (masterSha256 === null || WITHOUT_MASTER.includes(status)) return undefined
	if (FROM_FALLBACK.includes(status))
		return fallback ? { from: 'fallback', fallback, masterSha256 } : undefined
	return masterFilename === null ? undefined : { from: 'archive', masterFilename, masterSha256 }
}

// the rows of the registry's text, validated; an error names the line
export function parseRegistry(raw: string, filePath = MASTERS_REGISTRY_PATH): RegistryRow[] {
	return parseJsonl(raw, filePath).map(({ line, value }) =>
		validate(registryRowSchema, value, `${filePath}:${line}: invalid registry row`),
	)
}

// the rows of the site's master registry; a missing file is an error
export async function loadMastersRegistry(root: string): Promise<RegistryRow[]> {
	let raw: string
	try {
		raw = await readFile(path.join(root, MASTERS_REGISTRY_PATH), 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT')
			throw new Error(`${MASTERS_REGISTRY_PATH}: missing; the master registry is required`, {
				cause: error,
			})
		throw error
	}
	return parseRegistry(raw)
}
