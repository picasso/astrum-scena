import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { z } from 'astro/zod'

import { sha256HexSchema } from '../../config/sha256-schema.ts'
import { validate } from '../../config/yaml-file.ts'
import { relativePathSchema } from '../../lib/images/masters-registry.ts'

// the contract with the photo matching tool: the request the core writes for it, and the decisions
// it writes into the site, which the core only reads

// the path of the decisions from the site root
export const PHOTO_MATCHES_PATH = 'data/images/photo-matches.json'

const nonempty = z.string().min(1)

export const photoRequestSchema = z
	.object({
		version: z.literal(1),
		project: nonempty,
		fallbackRoot: nonempty.optional(),
		photos: z.array(
			z
				.object({
					key: nonempty,
					id: nonempty,
					title: nonempty.optional(),
					// the former name of the file, a hint for the search
					fileName: nonempty.optional(),
					image: nonempty,
					fallback: relativePathSchema.optional(),
				})
				.strict(),
		),
	})
	.strict()
	.refine(
		({ fallbackRoot, photos }) =>
			fallbackRoot !== undefined || photos.every(({ fallback }) => fallback === undefined),
		{ message: 'a photo with a fallback needs fallbackRoot', path: ['fallbackRoot'] },
	)

export type PhotoRequest = z.infer<typeof photoRequestSchema>

const keySchema = nonempty.meta({
	description:
		'The photo: its `legacyId`, or `photo:<id>` with the id of its registry row or, without a row, of the photo.',
})

const noteFields = {
	width: z.number().int().positive().optional().meta({ description: 'The width of the file.' }),
	height: z.number().int().positive().optional().meta({ description: 'The height of the file.' }),
	by: z.string().optional().meta({ description: 'Who decided.' }),
	decidedAt: z.string().optional().meta({ description: 'When it was decided.' }),
	hint: z.string().optional().meta({ description: 'What is known of the archive version.' }),
	waitsFor: z.string().optional().meta({
		description:
			'The original a web master is still to be made from, as a path under the masters root.',
	}),
}

const WITH_FILE = ['matched', 'fallback'] as const
const WITHOUT_FILE = ['later', 'skip', 'open'] as const
export const PHOTO_MATCH_STATUSES = [...WITH_FILE, ...WITHOUT_FILE] as const

const STATUS_DESCRIPTION =
	'`matched`: the archive version is found; `fallback`: there is none, and the fallback copy stays; `later`: the copy stands in until the archive version is found; `skip`: the photo gets no master; `open`: not decided.'

const photoMatchSchema = z.discriminatedUnion('status', [
	z.looseObject({
		key: keySchema,
		status: z.enum(WITH_FILE).meta({ description: STATUS_DESCRIPTION }),
		file: relativePathSchema.meta({
			description:
				'The file, as a path under the masters root for `matched` and under the fallback root for `fallback`; only these two need it.',
		}),
		sha256: sha256HexSchema.meta({
			description: 'The sha256 of the bytes of the file, written with it.',
		}),
		...noteFields,
	}),
	z.looseObject({
		key: keySchema,
		status: z.enum(WITHOUT_FILE).meta({ description: STATUS_DESCRIPTION }),
		...noteFields,
	}),
])

export const photoMatchesFileSchema = z
	.looseObject({
		version: z.literal(1).meta({ description: 'The version of the file format.' }),
		project: nonempty.meta({ description: 'The site the decisions are of.' }),
		photos: z
			.array(photoMatchSchema)
			.meta({ description: 'The decisions, one per photo; the keys are unique.' }),
	})
	.superRefine(({ photos }, context) => {
		const seen = new Set<string>()
		photos.forEach(({ key }, index) => {
			if (seen.has(key))
				context.addIssue({
					code: 'custom',
					message: `repeats "${key}"`,
					path: ['photos', index, 'key'],
				})
			seen.add(key)
		})
	})
	.meta({
		description:
			'The decisions on the masters of the photos. The photo matching tool writes them, `astrum-scena photos identify` carries them into the master registry; the core never writes the file.',
	})

export type PhotoMatch = z.infer<typeof photoMatchSchema>
export type PhotoMatches = z.infer<typeof photoMatchesFileSchema>

export function parsePhotoMatches(raw: string): PhotoMatches {
	let value: unknown
	try {
		value = JSON.parse(raw)
	} catch (error) {
		throw new Error(`${PHOTO_MATCHES_PATH}: invalid JSON`, { cause: error })
	}
	return validate(photoMatchesFileSchema, value, PHOTO_MATCHES_PATH)
}

// undefined when the site has no decisions yet
export async function loadPhotoMatches(root: string): Promise<PhotoMatches | undefined> {
	let raw: string
	try {
		raw = await readFile(path.join(root, PHOTO_MATCHES_PATH), 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
		throw error
	}
	return parsePhotoMatches(raw)
}
