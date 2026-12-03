import { describe, expect, it } from 'vitest'

import type { ModuleDictionary } from '../manifest.ts'
import { coursesModule } from './manifest.ts'

const dictionaries = Object.entries(coursesModule.i18n?.dictionaries ?? {}).filter(
	(entry): entry is [string, ModuleDictionary] => entry[1] !== undefined,
)

const text = (dictionary: ModuleDictionary, key: string): string => {
	const value = dictionary[key]
	if (value === undefined) throw new Error(`no "${key}" in the courses dictionary`)
	return value.toLowerCase()
}

describe('courses dictionaries', () => {
	it('covers more than one locale', () => {
		expect(dictionaries.length).toBeGreaterThanOrEqual(2)
	})

	it.each(dictionaries)(
		'names the more-courses block after the module title in %s',
		(_locale, dictionary) => {
			const title = text(dictionary, 'courses.title')
			expect(title.trim()).not.toBe('')
			expect(text(dictionary, 'courses.moreDocuments.heading')).toContain(title)
			expect(text(dictionary, 'courses.moreDocuments.label')).toContain(title)
			for (const key of ['courses.moreDocuments.heading', 'courses.moreDocuments.label'])
				expect(text(dictionary, key)).not.toMatch(/tour|тур/)
		},
	)
})
