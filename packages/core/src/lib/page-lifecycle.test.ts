// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'

import { mountOnEachPage } from './page-lifecycle.ts'

const leave = () => document.dispatchEvent(new Event('astro:before-swap'))
const arrive = (html: string) => {
	document.body.innerHTML = html
	document.dispatchEvent(new Event('astro:page-load'))
}

it('mounts at once, then once per page that has the root, and tears down before each swap', () => {
	const teardown = vi.fn()
	const mount = vi.fn<(root: HTMLElement) => () => void>(() => teardown)
	document.body.innerHTML = '<p class="root" id="first"></p>'
	mountOnEachPage('.root', mount)
	expect(mount.mock.calls.map(([root]) => root.id)).toEqual(['first'])

	// the load event of the page it already mounted
	document.dispatchEvent(new Event('astro:page-load'))
	expect(mount).toHaveBeenCalledTimes(1)
	expect(teardown).not.toHaveBeenCalled()

	leave()
	expect(teardown).toHaveBeenCalledTimes(1)
	arrive('<p>another page</p>')
	expect(mount).toHaveBeenCalledTimes(1)

	leave()
	expect(teardown).toHaveBeenCalledTimes(1)
	arrive('<p class="root" id="second"></p>')
	expect(mount.mock.calls.map(([root]) => root.id)).toEqual(['first', 'second'])
})
