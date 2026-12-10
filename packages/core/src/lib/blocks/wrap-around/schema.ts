import { z } from 'astro/zod'

import { CONTENT_GAPS, type ContentGap } from '../content-gap.ts'
import { imageActionSchema } from '../image-action.ts'

// public contract from docs/blocks/wrap-around.md; checks only the shape of authored props, while
// target existence and image resolution need the catalog and collections and live in the view-model

const wrapGap = z.enum(CONTENT_GAPS as unknown as [ContentGap, ...ContentGap[]])

const imageAction = imageActionSchema

export type { ImageAction } from '../image-action.ts'

// only managed images: `.strict()` rejects an external `src`, ready-made srcset/sizes and legacy
// fields. `alt=""` is a deliberate decorative image; `caption: false` suppresses the caption
const wrapAroundImage = z
	.object({
		imageId: z.string().min(1).meta({ description: 'The id of the photo.' }),
		alt: z.string().optional().meta({
			description: 'The alt text over the photo\'s own; `""` marks a decorative image.',
		}),
		caption: z
			.union([z.string(), z.literal(false)])
			.optional()
			.meta({ description: "The caption over the photo's own; `false` drops it." }),
		action: imageAction
			.optional()
			.meta({ description: 'The click action of this image over the block `action`.' }),
	})
	.strict()

export type WrapAroundImage = z.infer<typeof wrapAroundImage>

const commonProps = {
	position: z
		.enum(['left', 'right'])
		.default('left')
		.meta({ description: 'The side the images float on.' }), // omitted means the width is picked automatically (width.ts)
	width: z.number().int().min(20).max(80).optional().meta({
		description:
			'The width of the images in percent of the reading column; picked from their aspect when left out.',
	}),
	outside: z.number().int().min(0).max(60).default(0).meta({
		description:
			'How much of the width breaks out of the reading column, in percent; needs `width` and leaves at least 20 points inside.',
	}),
	textGap: wrapGap.default('small').meta({
		description: 'The gap between the images and the text, on the shared spacing scale.',
	}),
	imageGap: wrapGap
		.default('small')
		.meta({ description: 'The vertical gap between the images.' }),
	frame: z
		.enum(['none', 'thin', 'medium', 'thick'])
		.default('thick')
		.meta({ description: 'The frame of each image.' }),
	frameColor: z
		.enum(['default', 'alt'])
		.default('default')
		.meta({ description: 'The color of the frame; no effect with `frame: none`.' }),
	action: imageAction.default('lightbox').meta({
		description: 'The click action of every image; an entry of `images` may override it.',
	}),
	inlineCaption: z
		.boolean()
		.default(false)
		.meta({ description: 'Shows the caption under each image.' }),
	lightboxCaption: z
		.boolean()
		.default(true)
		.meta({ description: 'Passes the captions to the viewer.' }),
	lightboxScope: z.enum(['block', 'page']).default('page').meta({
		description: '`page` joins the viewer group of the page, `block` keeps a group of its own.',
	}),
} as const

// `imageId` is a shorthand for a single image without per-image overrides. A refine rather than a
// union keeps precise error paths for the other props; the output always carries `images`
export const wrapAroundPropsSchema = z
	.object({
		imageId: z
			.string()
			.min(1)
			.optional()
			.meta({ description: 'One photo by its id; excludes `images`.' }),
		images: z.array(wrapAroundImage).min(1).optional().meta({
			description:
				'The photos with their overrides, one to four recommended; excludes `imageId`.',
		}),
		...commonProps,
	})
	.strict()
	.superRefine((props, ctx) => {
		const hasImageId = props.imageId !== undefined
		const hasImages = props.images !== undefined
		if (hasImageId === hasImages) {
			ctx.addIssue({
				code: 'custom',
				path: hasImageId ? ['images'] : ['imageId'],
				message: 'provide exactly one of imageId or images',
			})
		}
		if (props.outside > 0 && props.width === undefined) {
			ctx.addIssue({
				code: 'custom',
				path: ['outside'],
				message: 'requires an explicit width',
			})
		}
		if (props.width !== undefined && props.outside > props.width - 20) {
			ctx.addIssue({
				code: 'custom',
				path: ['outside'],
				message: 'must leave at least 20 percentage points for the float slot',
			})
		}
	})
	.transform((props) => {
		if (props.images) {
			const normalized = { ...props }
			delete normalized.imageId
			return { ...normalized, images: props.images }
		}
		const { imageId, ...rest } = props
		return { ...rest, images: [{ imageId: imageId! }] }
	})
	.meta({
		description:
			'One to a few managed photos that float beside the text, which wraps around them.',
	})

type WrapAroundCommonInput = Omit<z.input<typeof wrapAroundPropsSchema>, 'imageId' | 'images'>
export type WrapAroundInput = WrapAroundCommonInput &
	({ imageId: string; images?: never } | { images: WrapAroundImage[]; imageId?: never })
export type WrapAroundProps = z.output<typeof wrapAroundPropsSchema>

export function parseWrapAroundProps(input: unknown): WrapAroundProps {
	const result = wrapAroundPropsSchema.safeParse(input)
	if (!result.success) {
		const issue = result.error.issues[0]
		const path = issue?.path.join('.') || '(root)'
		throw new Error(`WrapAround: invalid props at ${path}: ${issue?.message}`)
	}
	return result.data
}
