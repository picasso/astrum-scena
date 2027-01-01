import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { JSONL_HEADER } from '../../../lib/images/jsonl.ts'
import { MASTERS_REGISTRY_PATH } from '../../../lib/images/masters-registry.ts'
import { type ImageSite, masterBytes, sha256 } from '../../images/__fixtures__/index.ts'
import { PHOTO_MATCHES_PATH } from '../contract.ts'

// the files of a synthetic site the photos commands read

export const PROJECT = 'example-site'

export const photoPath = ({ site }: ImageSite, id: string): string =>
	path.join(site, 'src/content/photos', `${id}.yaml`)

export const readPhoto = (fixture: ImageSite, id: string): string =>
	readFileSync(photoPath(fixture, id), 'utf8')

export const addPhoto = (fixture: ImageSite, id: string, identity = '', status = 'draft'): void =>
	writeFileSync(
		photoPath(fixture, id),
		`title:\n    en: 'The ${id}'\nstatus: ${status} # owner\n${identity}`,
	)

export const identityOf = (digest: string, master: string): string =>
	`sha256: ${digest}\nmaster: ${master}\n`

export async function addFile(root: string, file: string, width: number): Promise<string> {
	const bytes = await masterBytes(width, 200)
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
	writeFileSync(path.join(root, file), bytes)
	return sha256(bytes)
}

const registryPath = ({ site }: ImageSite): string => path.join(site, MASTERS_REGISTRY_PATH)

export const writeRegistry = (fixture: ImageSite, rows: readonly object[]): void =>
	writeFileSync(
		registryPath(fixture),
		JSONL_HEADER + rows.map((row) => `${JSON.stringify(row)}\n`).join(''),
	)

export const readRegistry = (fixture: ImageSite): string =>
	readFileSync(registryPath(fixture), 'utf8')

export const registryRows = (fixture: ImageSite): Record<string, unknown>[] =>
	readRegistry(fixture)
		.trimEnd()
		.split('\n')
		.slice(1)
		.map((line) => JSON.parse(line) as Record<string, unknown>)

export const matchesText = (photos: readonly object[], project = PROJECT): string =>
	`${JSON.stringify({ version: 1, project, photos }, null, 2)}\n`

export function writeMatches(fixture: ImageSite, photos: readonly object[]): void {
	const file = path.join(fixture.site, PHOTO_MATCHES_PATH)
	mkdirSync(path.dirname(file), { recursive: true })
	writeFileSync(file, matchesText(photos))
}
