import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { replaceFiles } from './replace-files.ts'

const failing = vi.hoisted(() => ({ rename: '', write: '', restore: '' }))
vi.mock('node:fs/promises', async (importOriginal) => {
	const fs = await importOriginal<typeof import('node:fs/promises')>()
	return {
		...fs,
		rename: (from: string, to: string) =>
			from.endsWith(`${failing.rename}.photos-new`) ||
			from.endsWith(`${failing.restore}.photos-old`)
				? Promise.reject(new Error('rename failed'))
				: fs.rename(from, to),
		writeFile: (...args: Parameters<typeof fs.writeFile>) =>
			(args[0] as string).endsWith(`${failing.write}.photos-new`)
				? Promise.reject(new Error('write failed'))
				: fs.writeFile(...args),
	}
})

const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-replace-files-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const at = (name: string) => path.join(root, name)
const changes = ['a', 'created', 'z'].map((name) => ({ file: at(name), content: 'new' }))
const contents = () =>
	Object.fromEntries(readdirSync(root).map((name) => [name, readFileSync(at(name), 'utf8')]))

beforeEach(() => {
	for (const name of readdirSync(root)) rmSync(at(name))
	for (const name of ['a', 'z']) writeFileSync(at(name), `old ${name}`)
	Object.assign(failing, { rename: '/none', write: '/none', restore: '/none' })
})

describe('replaceFiles', () => {
	it('writes every file and leaves nothing beside them', async () => {
		await replaceFiles(changes)
		expect(contents()).toEqual({ a: 'new', created: 'new', z: 'new' })
	})

	it.each(['rename', 'write'] as const)(
		'brings every file back when the last %s fails',
		async (step) => {
			failing[step] = '/z'
			await expect(replaceFiles(changes)).rejects.toThrow(`${step} failed`)
			expect(contents()).toEqual({ a: 'old a', z: 'old z' })
		},
	)

	it('keeps the previous bytes and names them when a file cannot be brought back', async () => {
		Object.assign(failing, { rename: '/z', restore: '/a' })
		await expect(replaceFiles(changes)).rejects.toThrow(
			`${at('a')} (its previous bytes: ${at('a.photos-old')})`,
		)
		expect(contents()).toMatchObject({ a: 'new', 'a.photos-old': 'old a', z: 'old z' })
	})
})
