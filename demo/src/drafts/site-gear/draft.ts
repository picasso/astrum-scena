import { defineDraft } from '@picasso-ai/astrum-scena'
import { z } from 'astro/zod'

// the demo's draft: a page of the gear the photographs were taken with, from a collection of its own,
// on the core's public API alone. It has no menu item; the page opens by its address
export default defineDraft({
	id: 'site-gear',
	collections: {
		'site-gear': {
			source: { base: 'src/content/site-gear', pattern: '*.yaml' },
			schema: z.object({
				name: z.string(),
				kind: z.enum(['camera', 'lens']),
				year: z.number().int(),
			}),
		},
	},
	segments: ['site-gear'],
	menu: ['site-gear'],
	config: z.object({ order: z.enum(['name', 'year']).default('name') }).strict(),
	i18n: {
		namespace: 'site-gear',
		dictionaries: {
			en: {
				'site-gear.title': 'Gear',
				'site-gear.heading': 'The gear behind the photographs',
				'site-gear.description': 'The cameras and lenses of the demo, by year.',
				'site-gear.intro': 'The cameras and lenses behind the photographs.',
				'site-gear.kind.camera': 'Camera',
				'site-gear.kind.lens': 'Lens',
			},
			ru: {
				'site-gear.title': 'Снаряжение',
				'site-gear.heading': 'Снаряжение за фотографиями',
				'site-gear.description': 'Камеры и объективы демо по годам.',
				'site-gear.intro': 'Камеры и объективы, которыми сделаны фотографии.',
				'site-gear.kind.camera': 'Камера',
				'site-gear.kind.lens': 'Объектив',
			},
		},
	},
})
