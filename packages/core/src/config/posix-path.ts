// the `node:path` checks the config schemas make, as POSIX defines them, so a schema loads without Node
export const isAbsolute = (value: string): boolean => value.startsWith('/')
