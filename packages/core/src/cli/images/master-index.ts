import { createHash } from 'node:crypto'
import { createReadStream, type Dirent } from 'node:fs'
import { readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'

// one pass over the masters root maps the sha256 of each file to its path, so a master is found by its
// bytes whatever its name and folder. Of byte-identical copies the first by path is taken

export type MasterIndex = {
	pathOf: (sha256: string) => string | undefined
	// a file of this name with any bytes: tells a changed master from a missing one
	hasFilename: (filename: string) => boolean
	// a symlink of this name that leaves the root; its bytes are never read
	hasEscapingLink: (filename: string) => boolean
	// folders and files the pass could not read, relative to the root
	unreadable: readonly string[]
}

export async function sha256File(filePath: string): Promise<string> {
	const hash = createHash('sha256')
	for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer)
	return hash.digest('hex')
}

export const isInside = (realCandidate: string, realRoot: string): boolean =>
	realCandidate === realRoot ||
	realCandidate.startsWith(realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep)

// symlinks are listed as files and never followed as folders
async function listFiles(
	root: string,
	unreadable: string[],
	relativeDir = '',
	files: string[] = [],
): Promise<string[]> {
	let entries: Dirent[]
	try {
		entries = await readdir(path.join(root, relativeDir), { withFileTypes: true })
	} catch (error) {
		if (relativeDir === '') throw error
		unreadable.push(relativeDir)
		return files
	}
	for (const entry of entries) {
		const relative = path.join(relativeDir, entry.name)
		if (entry.isDirectory()) await listFiles(root, unreadable, relative, files)
		else if (entry.isFile() || entry.isSymbolicLink()) files.push(relative)
	}
	return files
}

const byCodeUnits = (left: string, right: string): number =>
	left < right ? -1 : left > right ? 1 : 0

// throws only when the root itself cannot be read
export async function indexMasters(mastersRoot: string): Promise<MasterIndex> {
	const realRoot = await realpath(mastersRoot)
	const unreadable: string[] = []
	const paths = new Map<string, string>()
	const filenames = new Set<string>()
	const escaping = new Set<string>()
	for (const relative of (await listFiles(mastersRoot, unreadable)).sort(byCodeUnits)) {
		const file = path.join(mastersRoot, relative)
		const filename = path.basename(relative)
		try {
			if (!isInside(await realpath(file), realRoot)) {
				escaping.add(filename)
				continue
			}
			if (!(await stat(file)).isFile()) continue
			const sha256 = await sha256File(file)
			filenames.add(filename)
			if (!paths.has(sha256)) paths.set(sha256, file)
		} catch {
			unreadable.push(relative)
		}
	}
	return {
		pathOf: (sha256) => paths.get(sha256),
		hasFilename: (filename) => filenames.has(filename),
		hasEscapingLink: (filename) => escaping.has(filename),
		unreadable: unreadable.sort(byCodeUnits),
	}
}
