import { createReadStream, realpathSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'

import type { Manifest } from '../../lib/images/manifest.ts'

// the files of one cache release over HTTP on 127.0.0.1, for a dev server that shows the release. It
// answers only the object keys of the manifest, never a path of the request joined to a directory

const LOOPBACK = '127.0.0.1'

export type ReleaseServer = { origin: string; close: () => Promise<void> }

// a key whose file is missing, or a link that leaves the release, is not served
function releaseFile(releaseDir: string, key: string): string | undefined {
	try {
		const file = realpathSync(path.join(releaseDir, key))
		const inside = file.startsWith(realpathSync(releaseDir) + path.sep)
		return inside && statSync(file).isFile() ? file : undefined
	} catch {
		return undefined
	}
}

const refuse = (response: ServerResponse, status: number): void => {
	response.writeHead(status).end()
}

export async function serveRelease(releaseDir: string, manifest: Manifest): Promise<ReleaseServer> {
	const formats = new Map<string, string>(
		Object.values(manifest.photos).flatMap((photo) =>
			photo.derivatives.map(({ objectKey, format }) => [`/${objectKey}`, format] as const),
		),
	)
	const server = createServer((request, response) => {
		if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(response, 405)
		const url = (request.url ?? '').split('?')[0]!
		const format = formats.get(url)
		const file = format && releaseFile(releaseDir, url.slice(1))
		if (!file) return refuse(response, 404)
		response.writeHead(200, {
			'content-type': `image/${format}`,
			'content-length': statSync(file).size,
			'cache-control': 'no-store',
		})
		if (request.method === 'HEAD') return response.end()
		createReadStream(file)
			.on('error', () => response.destroy())
			.pipe(response)
	})
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject)
		server.listen(0, LOOPBACK, resolve)
	})
	return {
		origin: `http://${LOOPBACK}:${(server.address() as AddressInfo).port}`,
		close: () =>
			new Promise((resolve) => {
				server.close(() => resolve())
				server.closeAllConnections()
			}),
	}
}
