import path from 'node:path'

import { type CliContext, stringOption } from '../context.ts'
import { type SiteEnv, siteEnv } from './site-env.ts'

// the masters and the fallback copies live outside the site, and their absolute paths never reach Git:
// they come from an option or from the environment. A relative option resolves against the current
// directory, a relative variable against the site root

export const MASTERS_OPTION = '--masters'
export const FALLBACK_OPTION = '--fallback'

export type ExternalRoots = {
	mastersRoot: string
	// only the registry rows with the status `fallback` or `later` need it
	fallbackRoot?: string
}

type RootContext = Pick<CliContext, 'cwd' | 'root' | 'options' | 'env'>

function rootOf(
	context: RootContext,
	option: string,
	variable: string | undefined,
): string | undefined {
	const value = stringOption(context, option)
	if (value !== undefined) return path.resolve(context.cwd, value)
	return variable === undefined ? undefined : path.resolve(context.root, variable)
}

export const resolveFallbackRoot = (
	context: RootContext,
	env: SiteEnv = siteEnv(context),
): string | undefined => rootOf(context, FALLBACK_OPTION, env.IMAGES_FALLBACK_ROOT)

// the error names the option and the variable, never their values
export function resolveExternalRoots(
	context: RootContext,
	env: SiteEnv = siteEnv(context),
): ExternalRoots {
	const mastersRoot = rootOf(context, MASTERS_OPTION, env.IMAGES_MASTERS_ROOT)
	const fallbackRoot = resolveFallbackRoot(context, env)
	if (mastersRoot === undefined)
		throw new Error(
			`the masters are outside the site; missing: ${MASTERS_OPTION} or IMAGES_MASTERS_ROOT. ` +
				'Pass the option or set the variable in the environment or in .env at the site root.',
		)
	return { mastersRoot, ...(fallbackRoot !== undefined ? { fallbackRoot } : {}) }
}
