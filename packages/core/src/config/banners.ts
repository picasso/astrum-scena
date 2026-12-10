import { z } from 'astro/zod'

// banner photos for surfaces without a document of their own (section indexes, Contacts). Only the
// photo id lives here: dimensions, dominant color, derivatives and alt resolve from the image
// manifest and the `photos` collection, so there is no second source of truth for media. The
// assignment is fixed rather than a random pick, otherwise visual baselines would be unstable.
// Albums and documents carry their cover in content (ADR-0013), so they are not listed here.

const photoIdSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

// `off` renders the text header instead of a photo; YAML 1.2 reads a bare `off` as a string
export const surfaceBannerSchema = z
	.union([z.literal('off'), photoIdSchema])
	.default('off')
	.meta({
		description:
			'The id of the photo the surface shows as its banner, or `off` for the text header.',
	})

const surfaceBannersSchema = z
	.object({
		portfolioIndex: surfaceBannerSchema.meta({
			description: 'The banner photo of the Portfolio index, or `off`.',
		}),
		articlesIndex: surfaceBannerSchema.meta({
			description: 'The banner photo of the articles index, or `off`.',
		}),
		contacts: surfaceBannerSchema.meta({
			description: 'The banner photo of the Contacts page, or `off`.',
		}),
	})
	.strict()
	.prefault({})
	.meta({
		description:
			'The banner photo of each surface without a document of its own; albums and documents name their cover in their content.',
	})

export const bannersSchema = z
	.object({
		surfaces: surfaceBannersSchema,
	})
	.strict()
	.prefault({})
	.meta({
		description:
			'Banner photos chosen by the site; a fixed photo per surface, never a random pick.',
	})

export type BannersConfig = z.infer<typeof bannersSchema>
export type BannerSurface = keyof BannersConfig['surfaces']
