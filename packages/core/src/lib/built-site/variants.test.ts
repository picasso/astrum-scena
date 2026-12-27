import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

import { VARIANT_CSS_DIRS } from '../variant-css.ts'
import { withDist } from './__fixtures__/dist.ts'
import {
	distSelectors,
	everyVariantCss,
	expectedVariantCss,
	normalizeSelector,
	selectorsOf,
	type VariantFiles,
	variantSignatures,
	variantViolations,
	withSharedImports,
} from './variants.ts'

const dir = (family: keyof typeof VARIANT_CSS_DIRS) => VARIANT_CSS_DIRS[family]
const LOOK = dir('card-look')
const EVERY: VariantFiles = {
	'menu-effect': [`${dir('menu-effect')}/grow.css`, `${dir('menu-effect')}/slide.css`],
	'top-pattern': [],
	'album-layout': [],
	'card-look': [`${LOOK}/compact.css`, `${LOOK}/strip.css`],
	'footer-mark': [],
}
const SOURCES: Record<string, string> = {
	[EVERY['menu-effect'][0]!]: '.menu a:hover::after { scale: 1.1 }\n.shared { color: red }',
	[EVERY['menu-effect'][1]!]: '.menu a > span[data-x="y"] { translate: 0 }',
	[EVERY['card-look'][0]!]: '.card.compact { padding: 0 }',
	[EVERY['card-look'][1]!]: "@import './compact.css';\n.card.strip { gap: 0 }",
	'src/components/shell.css': '.shared { color: blue }\n@keyframes spin { from { rotate: 0 } }',
}
const selectors = new Map(
	Object.entries(SOURCES).map(([file, css]) => [file, selectorsOf([postcss.parse(css)])]),
)
const signatures = variantSignatures(selectors, EVERY)

describe('normalizeSelector', () => {
	it('rewrites a selector the way the minifier does', () => {
		expect(normalizeSelector('.a  >  b ,\n.c::before [ data-x = "y" ]')).toBe(
			'.a>b,.c:before [data-x=y]',
		)
	})
})

describe('variantSignatures', () => {
	it('keeps the selectors only the variant declares, never a keyframe step', () => {
		expect(Object.fromEntries(signatures)).toEqual({
			[EVERY['menu-effect'][0]!]: ['.menu a:hover:after'],
			[EVERY['menu-effect'][1]!]: ['.menu a>span[data-x=y]'],
			[EVERY['card-look'][0]!]: ['.card.compact'],
			[EVERY['card-look'][1]!]: ['.card.strip'],
		})
	})

	it('fails on a variant without a selector of its own or missing from the sources', () => {
		const copy = new Map(selectors)
		copy.set(EVERY['menu-effect'][1]!, new Set(['.shared']))
		expect(() => variantSignatures(copy, EVERY)).toThrow(
			`${EVERY['menu-effect'][1]}: declares no selector of its own`,
		)
		copy.delete(EVERY['menu-effect'][1]!)
		expect(() => variantSignatures(copy, EVERY)).toThrow('variant stylesheet not found')
	})
})

describe('withSharedImports', () => {
	it('adds the family files a selected file imports', () => {
		expect(
			withSharedImports(
				[EVERY['card-look'][1]!],
				EVERY['card-look'],
				(file) => SOURCES[file]!,
			),
		).toEqual([EVERY['card-look'][0], EVERY['card-look'][1]])
	})
})

describe('distSelectors', () => {
	it('reads the CSS files and the inline style blocks of the pages', () => {
		withDist(
			{
				'_astro/a.css': '.menu a:hover:after{scale:1.1}',
				'en/index.html': '<style>.card.strip{gap:0}</style>',
			},
			(dist) =>
				expect([...distSelectors(dist)].sort()).toEqual([
					'.card.strip',
					'.menu a:hover:after',
				]),
		)
	})
})

describe('variantViolations', () => {
	const expected: VariantFiles = {
		...EVERY,
		'menu-effect': [EVERY['menu-effect'][0]!],
		'card-look': [...EVERY['card-look']],
	}
	const check = (shipped: string[]) =>
		variantViolations({ shipped: new Set(shipped), every: EVERY, expected, signatures })

	it('passes a build with exactly the selected variants', () => {
		expect(check(['.menu a:hover:after', '.card.compact', '.card.strip'])).toEqual([])
	})

	it('names an unselected variant in dist and a selected one missing from it', () => {
		expect(check(['.menu a>span[data-x=y]', '.card.compact', '.card.strip'])).toEqual([
			'menu-effect: the selected variant grow is missing from dist (.menu a:hover:after)',
			'menu-effect: the unselected variant slide is in dist (.menu a>span[data-x=y])',
		])
	})
})

describe('everyVariantCss and expectedVariantCss', () => {
	it('lists the stylesheets of each family and adds what the selected ones import', () => {
		const files = Object.fromEntries(
			Object.entries(SOURCES).filter(([file]) => file.endsWith('.css')),
		)
		withDist(
			{
				...files,
				[`${dir('top-pattern')}/README.md`]: '',
				[`${dir('album-layout')}/.keep`]: '',
				[`${dir('footer-mark')}/.keep`]: '',
			},
			(core) => {
				const every = everyVariantCss(core)
				expect(every).toEqual(EVERY)
				expect(
					expectedVariantCss(
						core,
						{ ...EVERY, 'card-look': [EVERY['card-look'][1]!] },
						every,
					)['card-look'],
				).toEqual(EVERY['card-look'])
			},
		)
	})
})
