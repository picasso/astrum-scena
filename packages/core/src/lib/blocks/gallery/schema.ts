import { z } from 'astro/zod'

import { focalPointSchema } from '../../content/schemas.ts'
import { CONTENT_GAPS, type ContentGap } from '../content-gap.ts'
import { imageActionSchema } from '../image-action.ts'

// public Gallery contract (docs/blocks/gallery.md); only the shape of authored props is checked
// here, while source existence, publication, source priority and album expansion need the catalog
// and collections and belong to the source and build resolvers

const galleryGap = z.enum(CONTENT_GAPS as unknown as [ContentGap, ...ContentGap[]])
const galleryLayout = z.enum(['rect', 'square', 'justified'])
// a literal union instead of `z.number().min(1).max(5)` keeps the inferred type `1 | 2 | 3 | 4 | 5`
// rather than `number`
const galleryColumns = z.union([
	z.literal(1),
	z.literal(2),
	z.literal(3),
	z.literal(4),
	z.literal(5),
])
const imageFrame = z.enum(['none', 'thin', 'medium', 'thick'])
const imageFrameColor = z.enum(['default', 'alt'])
const lightboxScope = z.enum(['block', 'page'])

// `alt=""` marks a deliberately decorative image, `caption: false` suppresses the caption, and a
// `focalPoint` override matters only when cropping; `.strict()` rejects an external `src`,
// ready-made srcset/sizes and other technical or legacy fields
const galleryImageOverrides = z
	.object({
		imageId: z.string().min(1).meta({ description: 'The id of the photo.' }),
		alt: z.string().optional().meta({
			description: 'The alt text over the photo\'s own; `""` marks a decorative image.',
		}),
		caption: z
			.union([z.string(), z.literal(false)])
			.optional()
			.meta({ description: "The caption over the photo's own; `false` drops it." }),
		action: imageActionSchema
			.optional()
			.meta({ description: 'The click action of this image over the gallery `action`.' }),
		focalPoint: focalPointSchema
			.optional()
			.meta({ description: "The crop focus over the photo's own, in percent." }),
	})
	.strict()

// normalizing the string shorthand before validation keeps field errors at their exact
// `images.N.<field>` path instead of a generic union message
const galleryImage = z.preprocess(
	(value) => (typeof value === 'string' ? { imageId: value } : value),
	galleryImageOverrides,
)

export type GalleryImageOverrides = z.output<typeof galleryImageOverrides>
// declared explicitly because `z.preprocess` infers its input as `unknown`, which would weaken
// `GalleryInput.images` to `unknown[]`
export type GalleryImageInput = string | z.input<typeof galleryImageOverrides>

export const galleryPropsSchema = z
	.object({
		imageSetId: z.string().min(1).optional().meta({
			description:
				'A named set of `src/content/config/image-sets.yaml`; the source of highest priority.',
		}),
		albumId: z
			.string()
			.min(1)
			.optional()
			.meta({ description: 'Every photo of an album; the second source.' }),
		images: z.array(galleryImage).min(1).optional().meta({
			description:
				"An explicit list of photos, each once: a plain photo id (`images={['id']}`) or an object with `imageId` and its overrides; the third source. The gallery needs at least one source and uses the first it has.",
		}),
		exclude: z.array(z.string().min(1)).default([]).meta({
			description: 'Photo ids removed from the source before the random pick, each once.',
		}),
		// absent means the whole pool is shown without random sampling
		randomCount: z.number().int().positive().optional().meta({
			description:
				'Shows this many distinct photos picked at random from the source; all of them when left out.',
		}),
		layout: galleryLayout.default('rect').meta({
			description:
				'`rect` and `square` crop the photos into a grid, `justified` keeps their aspect in rows of equal height.',
		}),
		columns: galleryColumns.default(3).meta({
			description:
				'The most cells per row: exact for `rect` and `square`, the target for `justified`.',
		}),
		// symmetric breakout from the prose on each side, in percent of the prose width; CSS also
		// caps it to the safe viewport space and drops it on mobile
		outside: z.number().int().min(0).max(60).default(0).meta({
			description:
				'How far the gallery breaks out of the reading column on each side, in percent of its width; capped to the viewport and dropped on a phone.',
		}),
		mobileFirstOnly: z
			.boolean()
			.default(true)
			.meta({ description: 'On a phone, shows only the first photo of the chosen set.' }),
		gap: galleryGap.default('small').meta({
			description: 'The gap between cells on the shared spacing scale of the content blocks.',
		}),
		frame: imageFrame.default('thin').meta({ description: 'The frame of each cell.' }),
		frameColor: imageFrameColor.default('default').meta({
			description:
				"The color of the frame, the theme's `default` or `alt`; no effect with `frame: none`.",
		}),
		action: imageActionSchema.default('lightbox').meta({
			description: 'The click action of every image; an entry of `images` may override it.',
		}),
		inlineCaption: z
			.boolean()
			.default(false)
			.meta({ description: 'Shows the captions over the previews.' }),
		lightboxCaption: z
			.boolean()
			.default(true)
			.meta({ description: 'Passes the captions to the viewer.' }),
		lightboxScope: lightboxScope.default('page').meta({
			description:
				'`page` joins the viewer group of the page, `block` keeps a group of its own.',
		}),
	})
	.strict()
	.superRefine((value, context) => {
		// several valid sources are allowed: the resolver picks one by strict priority and reports
		// the ignored ones
		if (
			value.imageSetId === undefined &&
			value.albumId === undefined &&
			value.images === undefined
		) {
			context.addIssue({
				code: 'custom',
				message: 'Gallery requires at least one of imageSetId, albumId or images',
				path: [],
			})
		}
		// authored duplicates are an error; only image set expansion deduplicates silently
		if (value.images) {
			const ids = value.images.map((image) => image.imageId)
			if (new Set(ids).size !== ids.length) {
				context.addIssue({
					code: 'custom',
					message: 'Gallery images must not repeat the same imageId',
					path: ['images'],
				})
			}
		}
		if (new Set(value.exclude).size !== value.exclude.length) {
			context.addIssue({
				code: 'custom',
				message: 'Gallery exclude must not contain duplicate IDs',
				path: ['exclude'],
			})
		}
	})
	.meta({
		description:
			'A gallery of managed photos from an image set, an album or a list: a grid or justified rows, with the viewer.',
	})

// `images` is overridden because `z.preprocess` would infer `unknown[]`
export type GalleryInput = Omit<z.input<typeof galleryPropsSchema>, 'images'> & {
	images?: GalleryImageInput[]
}
export type GalleryProps = z.output<typeof galleryPropsSchema>

export function parseGalleryProps(input: unknown): GalleryProps {
	const result = galleryPropsSchema.safeParse(input)
	if (!result.success) {
		const issue = result.error.issues[0]
		const path = issue?.path.join('.') || '(root)'
		throw new Error(`Gallery: invalid props at ${path}: ${issue?.message}`)
	}
	return result.data
}
