import { afterEach, expect, it, vi } from 'vitest'

// the contact island is the client graph that builds schemas: none of them may probe `Function`,
// which the site's CSP (no 'unsafe-eval') reports as a violation. Nothing else is imported here, so
// the dynamic import below is the first to build a schema in this file's module graph

afterEach(() => {
	vi.unstubAllGlobals()
})

it('builds the contact schemas without probing Function', async () => {
	const probe = vi.fn()
	const NativeFunction = Function
	vi.stubGlobal(
		'Function',
		new Proxy(NativeFunction, {
			apply: (target, self, args: string[]) => {
				probe(args)
				return Reflect.apply(target, self, args)
			},
			construct: (target, args: string[]) => {
				probe(args)
				return Reflect.construct(target, args)
			},
		}),
	)
	const { contactSubmissionSchema } = await import('./schema.ts')
	contactSubmissionSchema.safeParse({})
	expect(probe).not.toHaveBeenCalled()
})
