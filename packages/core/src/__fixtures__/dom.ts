import { builtinEnvironments } from 'vitest/environments'

// the jsdom globals for a test in the node environment, imported before anything that reads
// `document`: such a test renders an `.astro` component through the Container API, which vitest's own
// jsdom environment cannot compile, and runs the component's script on that markup
await builtinEnvironments.jsdom.setup(globalThis, {})
