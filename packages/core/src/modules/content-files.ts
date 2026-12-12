import { readdirSync } from 'node:fs'
import path from 'node:path'

import type { ModuleManifest } from './manifest.ts'
import { MODULES } from './registry.ts'

// the module checks that read the site's files; registry.ts stays free of Node so the config schema
// that imports it loads anywhere

const sectionHint = (id: string): string => `site.yaml (modules.${id})`

// any file or link but a hidden one (`.DS_Store`) counts as content
const hasFiles = (directory: string): boolean => {
	try {
		return readdirSync(directory, { recursive: true, withFileTypes: true }).some(
			(entry) => (entry.isFile() || entry.isSymbolicLink()) && !entry.name.startsWith('.'),
		)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
		throw error
	}
}

// content of a module the site has not enabled would silently never be built
export function disabledModuleContentErrors(
	root: string,
	enabledIds: readonly string[],
	modules: readonly ModuleManifest[] = MODULES,
): string[] {
	return modules
		.filter((module) => !enabledIds.includes(module.id))
		.flatMap((module) =>
			Object.values(module.collections)
				.map((collection) => path.posix.normalize(collection.source.base))
				.filter((base) => hasFiles(path.resolve(root, base)))
				.map(
					(base) =>
						`${base}: content of module "${module.id}", which is not enabled in ${sectionHint(module.id)}`,
				),
		)
}
