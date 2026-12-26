import Swiper from 'swiper'
import { A11y, Autoplay, EffectFade, Navigation, Pagination } from 'swiper/modules'

import type { Teardown } from '../page-lifecycle.ts'

// the behaviour of the home slider over the server markup of components/hero-slider.astro, which also
// carries its labels and timing in `data-*`

// exposes Swiper to e2e as `window.__heroSwiper`
type HeroSliderWindow = Window & { __heroSwiper?: Swiper }

// why autoplay stands still: the pause button or the open menu
type PauseReason = 'user' | 'menu'

// the side swaps in the invisible middle (45–55% of 1.9s) of hero-pagination-crossfade
const PAGINATION_SWAP_MS = 950
// for a browser without requestIdleCallback, such as Safari
const IDLE_FALLBACK_MS = 200

function required<T extends Element>(root: Element, selector: string): T {
	const element = root.querySelector<T>(selector)
	if (!element) throw new Error(`hero slider: no ${selector}`)
	return element
}

export function startHeroSlider(shell: HTMLElement): Teardown {
	const toggle = required<HTMLButtonElement>(shell, '.hero-autoplay-toggle')
	const paginationEl = required<HTMLElement>(shell, '.swiper-pagination')
	const { labelPrev, labelNext, labelPause, labelPlay } = shell.dataset
	const speed = Number(shell.dataset.speed)
	const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
	const pauseReasons = new Set<PauseReason>()

	// the handlers also run inside Swiper's constructor, so each takes the instance
	const reflectRunning = (swiper: Swiper) => {
		shell.dataset.autoplayRunning = String(swiper.autoplay.running)
	}

	// pagination bullets sit opposite the active slide's copy
	let align = shell.dataset.activeAlign
	let swapTimer: ReturnType<typeof setTimeout> | undefined
	const cancelSwap = () => {
		clearTimeout(swapTimer)
		swapTimer = undefined
	}
	const reflectActiveAlign = (swiper: Swiper) => {
		const next =
			swiper.slides[swiper.realIndex]?.querySelector<HTMLElement>('.hero-copy')?.dataset.align
		const changed = next !== align
		align = next
		if (motion.matches) {
			// a pending swap would later apply the previous slide's side over the active one
			cancelSwap()
			shell.dataset.activeAlign = next
			return
		}
		// a crossfade in flight already ends on this side
		if (!changed) return
		// the reflow restart makes every side change start the keyframe from zero under fast navigation
		paginationEl.classList.remove('hero-pagination-shift')
		void paginationEl.offsetWidth
		paginationEl.classList.add('hero-pagination-shift')
		cancelSwap()
		swapTimer = setTimeout(() => {
			shell.dataset.activeAlign = next
			swapTimer = undefined
		}, PAGINATION_SWAP_MS)
	}

	const swiper = new Swiper(required<HTMLElement>(shell, '.hero-swiper'), {
		modules: [EffectFade, Navigation, Pagination, Autoplay, A11y],
		effect: 'fade',
		fadeEffect: { crossFade: true },
		speed: motion.matches ? 0 : speed,
		rewind: true,
		autoplay: { delay: Number(shell.dataset.autoplayDelay), disableOnInteraction: false },
		navigation: {
			prevEl: required<HTMLElement>(shell, '.swiper-button-prev'),
			nextEl: required<HTMLElement>(shell, '.swiper-button-next'),
		},
		pagination: { el: paginationEl, clickable: true },
		a11y: { prevSlideMessage: labelPrev, nextSlideMessage: labelNext },
		on: {
			autoplayStart: reflectRunning,
			autoplayStop: reflectRunning,
			// until the first slide change, CSS leaves the server-rendered text as painted, so the home
			// H1 (the LCP element) never waits for the entrance animation; slideChange does not fire
			// for the first slide
			slideChange: (instance) => {
				instance.el.classList.add('hero-navigated')
				reflectActiveAlign(instance)
			},
		},
	})
	const heroWindow: HeroSliderWindow = window
	heroWindow.__heroSwiper = swiper

	const applyPause = () => {
		const run = pauseReasons.size === 0 && !motion.matches
		if (run !== swiper.autoplay.running) {
			if (run) swiper.autoplay.start()
			else swiper.autoplay.stop()
		}
		const paused = pauseReasons.has('user')
		toggle.setAttribute('aria-pressed', String(paused))
		toggle.setAttribute('aria-label', (paused ? labelPlay : labelPause) ?? '')
		toggle.hidden = motion.matches
	}

	// reduced motion counts as the visitor's own pause: once it is over, only the button resumes
	const onMotionChange = () => {
		swiper.params.speed = motion.matches ? 0 : speed
		if (motion.matches) pauseReasons.add('user')
		applyPause()
	}
	const onMenuOpen = () => {
		pauseReasons.add('menu')
		applyPause()
	}
	const onMenuClose = () => {
		pauseReasons.delete('menu')
		applyPause()
	}
	// WCAG 2.2.2 requires a pause control for motion lasting over 5s
	const onToggle = () => {
		if (!pauseReasons.delete('user')) pauseReasons.add('user')
		applyPause()
	}

	// the menu may have opened before the slider started
	if (document.documentElement.dataset.menuOpen === 'true') pauseReasons.add('menu')
	onMotionChange()
	motion.addEventListener('change', onMotionChange)
	window.addEventListener('menu:open', onMenuOpen)
	window.addEventListener('menu:close', onMenuClose)
	toggle.addEventListener('click', onToggle)
	shell.dataset.ready = 'true'

	return () => {
		motion.removeEventListener('change', onMotionChange)
		window.removeEventListener('menu:open', onMenuOpen)
		window.removeEventListener('menu:close', onMenuClose)
		toggle.removeEventListener('click', onToggle)
		cancelSwap()
		swiper.destroy(true, false)
		delete heroWindow.__heroSwiper
	}
}

// starts the slider once the browser is idle: the first slide is already painted by the server markup
export function mountHeroSlider(shell: HTMLElement): Teardown {
	let teardown: Teardown | undefined
	const start = () => {
		teardown = startHeroSlider(shell)
	}
	const idle = typeof window.requestIdleCallback === 'function'
	const handle = idle
		? window.requestIdleCallback(start)
		: window.setTimeout(start, IDLE_FALLBACK_MS)
	return () => {
		if (idle) window.cancelIdleCallback(handle)
		else window.clearTimeout(handle)
		teardown?.()
	}
}
