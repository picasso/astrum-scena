import '../__fixtures__/dom.ts'

import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { site } from '../config/site.ts'
import { siteRoot } from '../config/site-root.ts'
import { useTranslations } from '../i18n/ui.ts'
import { loadFeaturedHome } from '../lib/featured.ts'
import { mountHeroSlider, startHeroSlider } from '../lib/hero/slider-client.ts'
import HeroSlider from './hero-slider.astro'

// the slider of the demo's home page with the real Swiper; `astro:content` is empty in the vitest
// container, so the collections are the demo's own entries
vi.mock('astro:content', async () => {
	const { siteRoot } = await import('../config/site-root.ts')
	const { loadContentSnapshot } = await import('../lib/content/files.ts')
	const snapshot = await loadContentSnapshot(siteRoot)
	const collections: Record<string, readonly unknown[]> = {
		articles: snapshot.articles,
		pages: snapshot.pages,
		photos: snapshot.photos,
		albums: snapshot.albums,
	}
	return { getCollection: async (name: string) => collections[name] ?? [] }
})

const LANG = site.content.locales[0]
const t = useTranslations(LANG)
const PAGINATION_SWAP_MS = 950

let markup: string
let featured: NonNullable<Awaited<ReturnType<typeof loadFeaturedHome>>>
beforeAll(async () => {
	featured = (await loadFeaturedHome(siteRoot, site.content.locales))!
	const container = await AstroContainer.create()
	markup = await container.renderToString(HeroSlider, { props: { lang: LANG, featured } })
})

const motion = Object.assign(new EventTarget(), { matches: false })
function reduceMotion(matches: boolean): void {
	motion.matches = matches
	motion.dispatchEvent(new Event('change'))
}

type SwiperProbe = {
	realIndex: number
	destroyed: boolean
	params: { speed: number }
	autoplay: { running: boolean }
	slideNext: () => void
	slideTo: (index: number) => void
}
const heroSwiper = () => (window as unknown as { __heroSwiper?: SwiperProbe }).__heroSwiper
const shell = () => document.querySelector<HTMLElement>('.hero-shell')!
const toggle = () => shell().querySelector<HTMLButtonElement>('.hero-autoplay-toggle')!
const running = () => shell().dataset.autoplayRunning
const alignOf = (index: number) =>
	shell().querySelectorAll<HTMLElement>('.hero-copy')[index]!.dataset.align
const menu = (event: 'open' | 'close') => {
	document.documentElement.dataset.menuOpen = String(event === 'open')
	window.dispatchEvent(new CustomEvent(`menu:${event}`))
}

let teardown: (() => void) | undefined
const start = () => {
	teardown = startHeroSlider(shell())
}

beforeEach(() => {
	vi.useFakeTimers()
	vi.stubGlobal('matchMedia', () => motion)
	// jsdom has no layout, and Swiper skips a slider of zero width
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
	motion.matches = false
	delete document.documentElement.dataset.menuOpen
	document.body.innerHTML = markup
})
afterEach(() => {
	teardown?.()
	teardown = undefined
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

describe('the server markup of the slider', () => {
	it('has every featured slide, one h1 and the controls before the script runs', () => {
		const slides = shell().querySelectorAll('.hero-swiper > .swiper-wrapper > .swiper-slide')
		expect(slides).toHaveLength(featured.slides.length)
		expect(shell().querySelectorAll('h1')).toHaveLength(1)
		expect(slides[0]!.querySelector('h1.hero-heading:not(.slide-title)')).toBeTruthy()
		expect(slides[1]!.querySelector('p.hero-heading.slide-title')).toBeTruthy()
		for (const control of ['button-prev', 'button-next', 'pagination'])
			expect(shell().querySelectorAll(`.hero-swiper > .swiper-${control}`)).toHaveLength(1)
		expect(running()).toBe('false')
		expect(shell().dataset.activeAlign).toBe(alignOf(0))
		expect(shell().dataset.ready).toBeUndefined()
	})

	it('loads only the first image eagerly', () => {
		const images = [...shell().querySelectorAll('img')]
		expect(images.map((image) => image.getAttribute('loading'))).toEqual(
			images.map((_, index) => (index === 0 ? 'eager' : 'lazy')),
		)
		expect(images[0]!.getAttribute('fetchpriority')).toBe('high')
		expect(images[0]!.hasAttribute('decoding')).toBe(false)
	})
})

describe('the hero slider', () => {
	it('starts with autoplay running, its controls labelled', () => {
		start()
		expect(running()).toBe('true')
		expect(shell().dataset.ready).toBe('true')
		const label = (selector: string) =>
			shell().querySelector(selector)!.getAttribute('aria-label')
		expect(label('.swiper-button-prev')).toBe(t('hero.slide.prev'))
		expect(label('.swiper-button-next')).toBe(t('hero.slide.next'))
		expect(toggle().getAttribute('aria-label')).toBe(t('hero.slide.pause'))
		expect(shell().querySelectorAll('.swiper-pagination-bullet')).toHaveLength(
			featured.slides.length,
		)
	})

	it('moves to the next slide after the delay of the config', () => {
		start()
		vi.advanceTimersByTime(site.slider.autoplayDelay - 100)
		expect(heroSwiper()!.realIndex).toBe(0)
		vi.advanceTimersByTime(200)
		expect(heroSwiper()!.realIndex).toBe(1)
	})

	it('leaves the first slide as painted until the first change', () => {
		start()
		const slider = shell().querySelector('.hero-swiper')!
		expect(slider.classList.contains('hero-navigated')).toBe(false)
		heroSwiper()!.slideNext()
		expect(slider.classList.contains('hero-navigated')).toBe(true)
	})

	it('swaps the pagination side in the middle of its crossfade', () => {
		start()
		const other = featured.slides.findIndex((_, index) => alignOf(index) !== alignOf(0))
		expect(other).toBeGreaterThan(0)
		heroSwiper()!.slideTo(other)
		const pagination = shell().querySelector('.swiper-pagination')!
		expect(pagination.classList.contains('hero-pagination-shift')).toBe(true)
		vi.advanceTimersByTime(PAGINATION_SWAP_MS - 1)
		expect(shell().dataset.activeAlign).toBe(alignOf(0))
		vi.advanceTimersByTime(1)
		expect(shell().dataset.activeAlign).toBe(alignOf(other))
	})

	it('drops the pending side swap when the side changes again before its middle', () => {
		start()
		const other = featured.slides.findIndex((_, index) => alignOf(index) !== alignOf(0))
		expect(other).toBeGreaterThan(0)
		heroSwiper()!.slideTo(other)
		vi.advanceTimersByTime(PAGINATION_SWAP_MS / 2)
		heroSwiper()!.slideTo(0)
		expect(heroSwiper()!.realIndex).toBe(0)
		// past the middle of the first crossfade, before that of the second
		vi.advanceTimersByTime(PAGINATION_SWAP_MS / 2 + 1)
		expect(shell().dataset.activeAlign).toBe(alignOf(0))
		vi.advanceTimersByTime(PAGINATION_SWAP_MS / 2)
		expect(shell().dataset.activeAlign).toBe(alignOf(0))
	})
})

describe('pauses', () => {
	it('stops while the menu is open and resumes after it', () => {
		start()
		expect(running()).toBe('true')
		menu('open')
		expect(running()).toBe('false')
		expect(heroSwiper()!.autoplay.running).toBe(false)
		// the menu is not the visitor's pause
		expect(toggle().getAttribute('aria-pressed')).toBe('false')
		menu('close')
		expect(running()).toBe('true')
		expect(heroSwiper()!.autoplay.running).toBe(true)
	})

	it('stays paused by a menu opened before the slider started', () => {
		document.documentElement.dataset.menuOpen = 'true'
		start()
		expect(running()).toBe('false')
		vi.advanceTimersByTime(2 * site.slider.autoplayDelay)
		expect(heroSwiper()!.realIndex).toBe(0)
		menu('close')
		expect(running()).toBe('true')
	})

	it('keeps the pause of the button across the menu', () => {
		start()
		toggle().click()
		expect(running()).toBe('false')
		expect(toggle().getAttribute('aria-pressed')).toBe('true')
		expect(toggle().getAttribute('aria-label')).toBe(t('hero.slide.play'))
		menu('open')
		menu('close')
		expect(running()).toBe('false')

		menu('open')
		toggle().click()
		expect(toggle().getAttribute('aria-pressed')).toBe('false')
		expect(running()).toBe('false')
		menu('close')
		expect(running()).toBe('true')
	})
})

describe('reduced motion', () => {
	it('has no autoplay, no pause button and no transition', () => {
		motion.matches = true
		start()
		expect(shell().dataset.ready).toBe('true')
		expect(running()).toBe('false')
		expect(toggle().hidden).toBe(true)
		expect(heroSwiper()!.params.speed).toBe(0)
		menu('open')
		menu('close')
		expect(running()).toBe('false')

		const other = featured.slides.findIndex((_, index) => alignOf(index) !== alignOf(0))
		heroSwiper()!.slideTo(other)
		expect(shell().dataset.activeAlign).toBe(alignOf(other))
	})

	it('stops a running slider, which then only the button resumes', () => {
		start()
		expect(running()).toBe('true')
		reduceMotion(true)
		expect(running()).toBe('false')
		expect(toggle().hidden).toBe(true)

		reduceMotion(false)
		expect(running()).toBe('false')
		expect(heroSwiper()!.params.speed).toBe(site.slider.speed)
		expect(toggle().hidden).toBe(false)
		expect(toggle().getAttribute('aria-pressed')).toBe('true')
		toggle().click()
		expect(running()).toBe('true')
	})
})

describe('a navigation away', () => {
	it('destroys Swiper and drops the timers and the window listeners', () => {
		start()
		const swiper = heroSwiper()!
		const root = shell()
		const other = featured.slides.findIndex((_, index) => alignOf(index) !== alignOf(0))
		swiper.slideTo(other)
		teardown!()
		teardown = undefined
		expect(swiper.destroyed).toBe(true)
		expect(heroSwiper()).toBeUndefined()
		vi.advanceTimersByTime(PAGINATION_SWAP_MS)
		expect(root.dataset.activeAlign).toBe(alignOf(0))
		menu('open')
		menu('close')
		reduceMotion(false)
		expect(root.dataset.autoplayRunning).toBe('false')
	})

	it('starts when the browser is idle, unless the page went before that', () => {
		const idle: (() => void)[] = []
		vi.stubGlobal('requestIdleCallback', (callback: () => void) => idle.push(callback))
		vi.stubGlobal('cancelIdleCallback', (handle: number) => (idle[handle - 1] = () => {}))
		teardown = mountHeroSlider(shell())
		expect(shell().dataset.ready).toBeUndefined()
		idle[0]!()
		expect(shell().dataset.ready).toBe('true')
		teardown()

		document.body.innerHTML = markup
		mountHeroSlider(shell())()
		for (const callback of idle.slice(1)) callback()
		expect(shell().dataset.ready).toBeUndefined()
	})

	it('starts on a timer in a browser without requestIdleCallback', () => {
		vi.stubGlobal('requestIdleCallback', undefined)
		teardown = mountHeroSlider(shell())
		expect(shell().dataset.ready).toBeUndefined()
		vi.runOnlyPendingTimers()
		expect(shell().dataset.ready).toBe('true')
	})

	it('never starts on that timer once the page went before it', () => {
		vi.stubGlobal('requestIdleCallback', undefined)
		mountHeroSlider(shell())()
		vi.advanceTimersByTime(1000)
		expect(shell().dataset.ready).toBeUndefined()
		expect(heroSwiper()).toBeUndefined()
	})
})
