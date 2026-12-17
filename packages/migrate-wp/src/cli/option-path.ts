import path from 'node:path'

// the path an option names, resolved from the current directory as every path option is, the site
// root of `--root` included; undefined when the option is not given
export const optionPath = (
	cwd: string,
	options: Readonly<Record<string, string | true>>,
	name: string,
): string | undefined => {
	const value = options[name]
	return typeof value === 'string' ? path.resolve(cwd, value) : undefined
}
