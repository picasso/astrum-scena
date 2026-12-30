import { readFile } from 'node:fs/promises'

import { parse as parseYaml } from 'yaml'

export const readYaml = async (file: string): Promise<unknown> =>
	parseYaml(await readFile(file, 'utf8'))

// a data file of the migration the site may go without: a missing one reads as the empty value
export async function readOptionalYaml(file: string, empty: unknown): Promise<unknown> {
	try {
		return await readYaml(file)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return empty
		throw error
	}
}

export const EMPTY_TRANSLATIONS = { version: 1, translations: [] }

export const EMPTY_ALBUM_EDITORIAL = { version: 1, albums: [] }
