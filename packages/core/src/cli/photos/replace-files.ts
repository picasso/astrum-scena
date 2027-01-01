import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

// replaces several files as one change: every new file is written next to its target before the first
// rename, and a failed rename puts the previous files back

export type FileChange = { file: string; content: string }

const copyPrevious = async (file: string, copy: string): Promise<boolean> => {
	try {
		await copyFile(file, copy)
		return true
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
		throw error
	}
}

export async function replaceFiles(changes: readonly FileChange[]): Promise<void> {
	const staged = changes.map((change) => ({
		...change,
		next: `${change.file}.photos-new`,
		previous: `${change.file}.photos-old`,
		existed: false,
	}))
	const replaced: typeof staged = []
	const notRestored: string[] = []
	try {
		for (const entry of staged) {
			await mkdir(path.dirname(entry.file), { recursive: true })
			await writeFile(entry.next, entry.content, 'utf8')
			entry.existed = await copyPrevious(entry.file, entry.previous)
		}
		for (const entry of staged) {
			await rename(entry.next, entry.file)
			replaced.push(entry)
		}
	} catch (error) {
		for (const { file, previous, existed } of replaced.reverse())
			try {
				if (existed) await rename(previous, file)
				else await rm(file)
			} catch {
				notRestored.push(existed ? `${file} (its previous bytes: ${previous})` : file)
			}
		if (notRestored.length === 0) throw error
		throw new Error(
			`${(error as Error).message}; restore by hand:\n  ${notRestored.join('\n  ')}`,
			{ cause: error },
		)
	} finally {
		for (const { next, previous } of staged) {
			await rm(next, { force: true })
			if (notRestored.length === 0) await rm(previous, { force: true })
		}
	}
}
