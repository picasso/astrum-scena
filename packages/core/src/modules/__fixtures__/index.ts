import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { CORE_ROOT } from '../../core-root.ts'
import { INTEGRATION_NAME } from '../../integration-parts.ts'
import { DRAFT_FILE, DRAFTS_DIR } from '../drafts.ts'

// a draft of a fixture site as a site writes it: `src/drafts/<id>/draft.ts`, which imports `astro/zod`
// (and, when it says so, the core), so the site gets both packages linked into its `node_modules`

export function linkDraftPackages(root: string): void {
	const modules = path.join(root, 'node_modules')
	const link = (target: string, name: string) => {
		const at = path.join(modules, name)
		mkdirSync(path.dirname(at), { recursive: true })
		if (!existsSync(at)) symlinkSync(target, at, 'dir')
	}
	link(path.join(CORE_ROOT, 'node_modules', 'astro'), 'astro')
	link(CORE_ROOT, INTEGRATION_NAME)
	if (!existsSync(path.join(root, 'package.json')))
		writeFileSync(path.join(root, 'package.json'), '{ "type": "module" }\n')
}

// the fields of a draft that owns a collection, a segment and a menu item named by its id, a section
// with a default and a title in `en` and `ru`; each field is TypeScript source, and `undefined` leaves
// a field out
export const draftFields = (id: string): Record<string, string> => ({
	id: `'${id}'`,
	collections: `{ '${id}': { source: { base: 'src/content/${id}', pattern: '*.yaml' }, schema: z.object({ name: z.string() }) } }`,
	segments: `['${id}']`,
	menu: `['${id}']`,
	config: `z.object({ order: z.enum(['name', 'year']).default('name') }).strict()`,
	i18n: `{ namespace: '${id}', dictionaries: { en: { '${id}.title': 'Gear' }, ru: { '${id}.title': 'Снаряжение' } } }`,
})

export type DraftOptions = {
	fields?: Record<string, string | undefined>
	// wraps the manifest in the core's `defineDraft`, imported from the package as a site imports it
	define?: boolean
	// the source of the whole file instead
	source?: string
	// a page of the draft at `/{locale}/<id>/`
	page?: boolean
}

export function writeDraft(root: string, id: string, options: DraftOptions = {}): string {
	linkDraftPackages(root)
	const dir = path.join(root, DRAFTS_DIR, id)
	mkdirSync(dir, { recursive: true })
	const fields = Object.entries({ ...draftFields(id), ...options.fields }).flatMap(
		([key, value]) => (value === undefined ? [] : [`\t${key}: ${value},`]),
	)
	const manifest = `{\n${fields.join('\n')}\n}`
	const source =
		options.source ??
		[
			...(options.define ? ["import { defineDraft } from '@picasso-ai/astrum-scena'"] : []),
			"import { z } from 'astro/zod'",
			'',
			`const typed: string = 'a type annotation Node strips'`,
			`export default ${options.define ? `defineDraft(${manifest})` : manifest}`,
			'',
		].join('\n')
	writeFileSync(path.join(dir, DRAFT_FILE), source)
	if (options.page) {
		const pages = path.join(dir, 'pages', '[locale]', id)
		mkdirSync(pages, { recursive: true })
		writeFileSync(path.join(pages, 'index.astro'), '---\n---\n\n<h1>Draft</h1>\n')
	}
	return root
}
