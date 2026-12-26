// binds a component's script to every page ClientRouter shows. The first call mounts at once, so the
// component does not wait for `astro:page-load`, which follows the window's load event; a later page
// is mounted on that event and torn down on `astro:before-swap`, before its DOM goes

export type Teardown = () => void

export function mountOnEachPage(selector: string, mount: (root: HTMLElement) => Teardown): void {
	let teardown: Teardown | undefined
	const start = () => {
		if (teardown) return
		const root = document.querySelector<HTMLElement>(selector)
		if (root) teardown = mount(root)
	}
	start()
	document.addEventListener('astro:page-load', start)
	document.addEventListener('astro:before-swap', () => {
		teardown?.()
		teardown = undefined
	})
}
