import { readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { csv, sha256File } from './files.ts'

// `masters:map` turns the masters the owner dropped by hand into `<reconciliation>/masters-found/
// wp-NNNNNN/` into a map with the path, SHA-256, size and dimensions of each: `found` for one file in a
// folder, `ambiguous` for several, `missing` for none. It never writes the master registry

export const FOUND_DIR = 'masters-found'
export const GENERATED_MAP_FILE = 'master-map.generated.csv'

export type MasterMapStatus = 'ambiguous' | 'found' | 'missing'

export type MasterMapRow = {
	dimensions: string
	legacyId: string
	masterPath: string
	masterSha256: string
	size: string
	status: MasterMapStatus
	wordpressId: number
}

const MASTER_EXTENSIONS = new Set([
	'.avif',
	'.dng',
	'.heic',
	'.jpeg',
	'.jpg',
	'.png',
	'.tif',
	'.tiff',
	'.webp',
])

const DROP_FOLDER = /^wp-(\d{6,})$/

export const isMasterFile = (name: string): boolean =>
	MASTER_EXTENSIONS.has(path.extname(name).toLowerCase())

export const masterMapStatus = (files: number): MasterMapStatus =>
	files === 0 ? 'missing' : files === 1 ? 'found' : 'ambiguous'

export function masterMapCsv(rows: readonly MasterMapRow[]): string {
	return csv([
		['legacyId', 'wordpressId', 'masterPath', 'masterSha256', 'size', 'dimensions', 'status'],
		...rows.map((row) => [
			row.legacyId,
			row.wordpressId,
			row.masterPath,
			row.masterSha256,
			row.size,
			row.dimensions,
			row.status,
		]),
	])
}

export function countByStatus(rows: readonly MasterMapRow[]): Record<string, number> {
	return Object.fromEntries(
		Object.entries(Object.groupBy(rows, (row) => row.status)).map(([status, values]) => [
			status,
			values?.length ?? 0,
		]),
	)
}

// a raw format sharp cannot read keeps its row, without dimensions
async function describeMaster(
	reconciliation: string,
	filePath: string,
): Promise<Pick<MasterMapRow, 'dimensions' | 'masterPath' | 'masterSha256' | 'size'>> {
	const [masterSha256, fileStat, metadata] = await Promise.all([
		sha256File(filePath),
		stat(filePath),
		sharp(filePath)
			.metadata()
			.catch(() => null),
	])
	return {
		dimensions:
			metadata?.width && metadata.height ? `${metadata.width}x${metadata.height}` : '',
		masterPath: path.relative(reconciliation, filePath).split(path.sep).join('/'),
		masterSha256,
		size: String(fileStat.size),
	}
}

export async function mapMasters(reconciliation: string): Promise<MasterMapRow[]> {
	const mastersRoot = path.join(reconciliation, FOUND_DIR)
	const folders = (await readdir(mastersRoot, { withFileTypes: true }))
		.filter((entry) => entry.isDirectory() && DROP_FOLDER.test(entry.name))
		.sort((left, right) => left.name.localeCompare(right.name))
	const rows: MasterMapRow[] = []
	for (const folder of folders) {
		const wordpressId = Number(DROP_FOLDER.exec(folder.name)![1])
		const legacyId = `wp:attachment:${wordpressId}`
		const directory = path.join(mastersRoot, folder.name)
		const files = (await readdir(directory, { withFileTypes: true }))
			.filter((entry) => entry.isFile() && isMasterFile(entry.name))
			.sort((left, right) => left.name.localeCompare(right.name))
		const status = masterMapStatus(files.length)
		if (files.length === 0) {
			rows.push({
				dimensions: '',
				legacyId,
				masterPath: '',
				masterSha256: '',
				size: '',
				status,
				wordpressId,
			})
			continue
		}
		for (const file of files)
			rows.push({
				...(await describeMaster(reconciliation, path.join(directory, file.name))),
				legacyId,
				status,
				wordpressId,
			})
	}
	await writeFile(path.join(reconciliation, GENERATED_MAP_FILE), masterMapCsv(rows), 'utf8')
	return rows
}
