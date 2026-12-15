import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

// the file helpers both master commands share: a streamed SHA-256 and a CSV with every cell quoted

export async function sha256File(filePath: string): Promise<string> {
	const hash = createHash('sha256')
	for await (const chunk of createReadStream(filePath)) hash.update(chunk)
	return hash.digest('hex')
}

const csvCell = (value: unknown): string => `"${String(value).replaceAll('"', '""')}"`

export const csv = (rows: readonly (readonly unknown[])[]): string =>
	`${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`

// the file name `normalize --reconciliation` gives the preview and the drop folder of a photo
export const wordpressKey = (wordpressId: number): string =>
	`wp-${String(wordpressId).padStart(6, '0')}`
