import { z } from 'astro/zod'

// content container widths (ADR-0008); the CSS token generator and the site both read them through
// src/config/loader.ts. The bounds are fail-closed, and prose ≤ medium ≤ standard ≤ gallery keeps
// each tier meaningful: the narrow reading column must not outgrow the document or index widths
export const layoutSchema = z
	.object({
		prose: z.number().int().min(320).max(1200).default(680).meta({
			description: 'The reading column in px, `--container-prose`; at most `medium`.',
		}),
		medium: z.number().int().min(600).max(1400).default(960).meta({
			description: 'The document width in px, `--container-medium`; at most `standard`.',
		}),
		standard: z.number().int().min(600).max(1600).default(1200).meta({
			description:
				'The width of card indexes and of a page with no width of its own in px, `--container-standard`; at most `gallery`.',
		}),
		gallery: z
			.number()
			.int()
			.min(600)
			.max(2560)
			.default(1440)
			.meta({ description: 'The width of photo galleries in px, `--container-gallery`.' }),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.prose > value.medium) {
			context.addIssue({
				code: 'custom',
				message: 'layout.prose must not exceed layout.medium',
				path: ['prose'],
			})
		}
		if (value.medium > value.standard) {
			context.addIssue({
				code: 'custom',
				message: 'layout.medium must not exceed layout.standard',
				path: ['medium'],
			})
		}
		if (value.standard > value.gallery) {
			context.addIssue({
				code: 'custom',
				message: 'layout.standard must not exceed layout.gallery',
				path: ['standard'],
			})
		}
	})
	.prefault({})
	.meta({
		description:
			'The content widths, generated into `src/generated/layout-tokens.css` by `astrum-scena layout-tokens`; `prose` ≤ `medium` ≤ `standard` ≤ `gallery`.',
	})

export type LayoutConfig = z.infer<typeof layoutSchema>

// the widths a site gets without `layout` in its `site.yaml`
export const DEFAULT_LAYOUT: LayoutConfig = layoutSchema.parse(undefined)
