import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import type { Loader } from 'astro/loaders'

import { draftDir, draftPagesDir } from './drafts.ts'

// the content layer keeps a collection's entries between builds and drops them only when the text of
// `content.config.ts` changes, and `glob` reuses an entry whose file is unchanged. A draft's schema
// lives in its own files, which Astro does not see, so an edit of the schema alone would leave the
// entries parsed by the old one; the loader of a draft's collection drops them when the draft's files
// change

export const DRAFT_DIGEST_KEY = 'astrum-scena:draft-digest'

// every file of the draft but its pages, which no schema reads, and the system's hidden ones
// (`.DS_Store`): path and contents
export function draftDigest(root: string, id: string): string {
	const dir = draftDir(root, id)
	const pages = draftPagesDir(root, id)
	const files = readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
		.map((entry) => path.join(entry.parentPath, entry.name))
		.filter((file) => !file.startsWith(pages + path.sep))
		.sort()
	const hash = createHash('sha256')
	for (const file of files)
		hash.update(path.relative(dir, file)).update('\0').update(readFileSync(file)).update('\0')
	return hash.digest('hex')
}

// the loader of a draft's collection: `loader`, after its store is cleared when the draft changed
export const draftLoader = (root: string, id: string, loader: Loader): Loader => ({
	...loader,
	load: async (context) => {
		const digest = draftDigest(root, id)
		if (context.meta.get(DRAFT_DIGEST_KEY) !== digest) {
			context.store.clear()
			context.meta.set(DRAFT_DIGEST_KEY, digest)
		}
		await loader.load(context)
	},
})
