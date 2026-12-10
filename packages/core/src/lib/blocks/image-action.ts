import { z } from 'astro/zod'

// click action shared by Wrap Around and Gallery (docs/blocks/wrap-around.md,
// docs/blocks/gallery.md); only the shape is checked here, while the album target and custom link
// safety need the catalog and collections and are resolved by each block's view model
export const imageActionSchema = z
	.union([
		z.literal('none'),
		z.literal('lightbox'),
		z.literal('photo'),
		z
			.object({
				type: z
					.literal('album')
					.meta({ description: '`album` opens an album, `custom` follows a link.' }),
				albumId: z.string().min(1).meta({ description: 'The id of the album to open.' }),
			})
			.strict(),
		z
			.object({
				type: z.literal('custom'),
				href: z
					.string()
					.min(1)
					.meta({ description: 'The link: an `http(s)` URL or a path of the site.' }),
				newTab: z
					.boolean()
					.optional()
					.meta({ description: 'Whether the link opens in a new tab.' }),
			})
			.strict(),
	])
	.meta({
		description:
			'What a click on an image does: nothing (`none`), open the viewer (`lightbox`), open the photo page (`photo`), open an album or follow a link.',
	})

export type ImageAction = z.infer<typeof imageActionSchema>
