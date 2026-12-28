import { describe, expect, it } from 'vitest'

import { privacySchema } from '../../config/privacy.ts'
import { ROOT_ROUTES, routesOf } from '../content/__fixtures__/routes.ts'
import { privacyControllerModel } from './controller.ts'

const { controller } = privacySchema.parse({
	controller: {
		name: { en: 'Example Person', ru: 'Пример Человека' },
		contact: { kind: 'internal', href: '/{lang}/contacts/' },
	},
})

describe('privacyControllerModel', () => {
	it('renders locale-specific identity and contact route from a fixture', () => {
		expect(privacyControllerModel(controller, 'en', routesOf())).toEqual({
			name: 'Example Person',
			contactHref: '/en/contacts/',
		})
		expect(privacyControllerModel(controller, 'ru', routesOf())).toEqual({
			name: 'Пример Человека',
			contactHref: '/ru/contacts/',
		})
		expect(privacyControllerModel(controller, 'ru', ROOT_ROUTES).contactHref).toBe('/contacts/')
	})
})
