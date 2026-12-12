import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { LoaderContext } from 'astro/loaders'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { writeDraft } from './__fixtures__/index.ts'
import { DRAFT_DIGEST_KEY, draftDigest, draftLoader } from './draft-loader.ts'
import { DRAFT_FILE, draftDir } from './drafts.ts'

const roots: string[] = []
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { force: true, recursive: true })
})

const site = (): string => {
	const root = writeDraft(mkdtempSync(path.join(tmpdir(), 'core-draft-loader-')), 'site-gear', {
		page: true,
	})
	roots.push(root)
	return root
}

// the parts of the loader context the draft's loader touches: the collection's store and meta, kept
// between loads as Astro keeps them between builds
function contextFor(): { context: LoaderContext; clear: ReturnType<typeof vi.fn> } {
	const meta = new Map<string, string>()
	const clear = vi.fn()
	const context = {
		store: { clear },
		meta: {
			get: (key: string) => meta.get(key),
			set: (key: string, value: string) => meta.set(key, value),
		},
	} as unknown as LoaderContext
	return { context, clear }
}

const edit = (root: string, file: string, text: string) => {
	const at = path.join(draftDir(root, 'site-gear'), file)
	mkdirSync(path.dirname(at), { recursive: true })
	writeFileSync(at, text)
}

describe('draftLoader', () => {
	it('clears the store when the files of the draft change, then loads', async () => {
		const root = site()
		const load = vi.fn()
		const loader = draftLoader(root, 'site-gear', { name: 'glob', load })
		const { context, clear } = contextFor()
		await loader.load(context)
		expect(clear).toHaveBeenCalledTimes(1)
		expect(load).toHaveBeenCalledWith(context)
		expect(clear.mock.invocationCallOrder[0]).toBeLessThan(load.mock.invocationCallOrder[0]!)

		edit(root, DRAFT_FILE, `// a schema edit\n${DRAFT_FILE}`)
		await loader.load(context)
		expect(clear).toHaveBeenCalledTimes(2)
		edit(root, 'schema.ts', 'export const year = 1')
		await loader.load(context)
		expect(clear).toHaveBeenCalledTimes(3)
		expect(load).toHaveBeenCalledTimes(3)
	})

	it('keeps the store while the files of the draft are the same', async () => {
		const root = site()
		const loader = draftLoader(root, 'site-gear', { name: 'glob', load: vi.fn() })
		const { context, clear } = contextFor()
		await loader.load(context)
		await loader.load(context)
		expect(clear).toHaveBeenCalledTimes(1)
		expect(context.meta.get(DRAFT_DIGEST_KEY)).toBe(draftDigest(root, 'site-gear'))
	})

	it('settles only when the loader it wraps does, with its rejection', async () => {
		const root = site()
		let finish: (() => void) | undefined
		let fail: ((error: Error) => void) | undefined
		const load = vi.fn(
			() =>
				new Promise<void>((done, reject) => {
					finish = done
					fail = reject
				}),
		)
		const loader = draftLoader(root, 'site-gear', { name: 'glob', load })
		const { context } = contextFor()
		let settled = false
		const loading = loader.load(context).then(() => (settled = true))
		await new Promise((done) => setTimeout(done, 10))
		expect(settled).toBe(false)
		finish!()
		await loading
		expect(settled).toBe(true)

		const failing = loader.load(context)
		fail!(new Error('the glob failed'))
		await expect(failing).rejects.toThrow('the glob failed')
	})
})

describe('draftDigest', () => {
	it("ignores the draft's pages and hidden files", () => {
		const root = site()
		const before = draftDigest(root, 'site-gear')
		edit(root, path.join('pages', '[locale]', 'site-gear', 'index.astro'), '<h1>Kit</h1>\n')
		edit(root, '.DS_Store', 'system')
		expect(draftDigest(root, 'site-gear')).toBe(before)
	})
})
