import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

// streamed, since an export may be larger than memory allows
export async function sha256File(filePath: string): Promise<string> {
	const hash = createHash('sha256')
	for await (const chunk of createReadStream(filePath)) hash.update(chunk)
	return hash.digest('hex')
}
