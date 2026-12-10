import { z } from 'astro/zod'

import { localizedLabelSchema } from './localized-label.ts'
import { localizedRouteTemplateSchema } from './localized-route.ts'

export const privacySchema = z
	.object({
		controller: z
			.object({
				name: localizedLabelSchema.meta({
					description:
						'The name of the data controller in each locale, as the privacy texts show it.',
				}),
				contact: z
					.object({
						kind: z.literal('internal').meta({
							description: '`internal`: the contact is a page of the site.',
						}),
						href: localizedRouteTemplateSchema.meta({
							description:
								'The route of the contact page, a `/{lang}/…` template resolved per locale.',
						}),
					})
					.strict()
					.meta({ description: 'Where a visitor reaches the controller.' }),
			})
			.strict()
			.meta({
				description:
					'The data controller of the site, named by the privacy notice and the contact form.',
			}),
	})
	.strict()
	.meta({ description: 'Who answers for the personal data the site handles.' })
