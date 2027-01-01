// the commands of the `astrum-scena` bin, a public API of the core: the API snapshot lists each with
// its options (`pnpm api:snapshot`), so removing one is a breaking change. Every command works on one
// site, whose root `--root` names (the current directory by default); `init` creates that site.

export const BIN = 'astrum-scena'

export const ROOT_OPTION = '--root <dir>'
export const HELP_OPTION = '--help'

export const GATES = [
	'config-lock',
	'config-defaults',
	'layout-tokens',
	'theme',
	'color-literals',
	'contrast',
	'css-layers',
	'pages',
	'image-files',
	'images-policy',
	'images-public-config',
	'images-bucket-peer',
	'place-gps-bounds',
	'content',
	'factcheck',
	'skills',
	'core-version',
	'page-budget',
	'lighthouse-config',
	'accepted-findings',
	'migration-data',
] as const
export type Gate = (typeof GATES)[number]

// the writer of files the site's owner edits by hand
export const OWNER = 'owner'

// the one contract each gate holds and who writes the files it pins: a command of the bin or the
// owner. A gate checks nothing another gate checks; the registry test keeps the contracts distinct
// and every writer a command or the owner
export const CONTRACTS: Record<Gate, { contract: string; writer: string }> = {
	'config-lock': {
		contract: 'site.lock.yaml is what resolving site.yaml over the core defaults makes',
		writer: 'config resolve',
	},
	'config-defaults': {
		contract: 'no key of site.yaml repeats a core default: deleting any changes site.lock.yaml',
		writer: OWNER,
	},
	'layout-tokens': {
		contract: 'the layout CSS tokens are what `layout` of the site config makes',
		writer: 'layout-tokens',
	},
	theme: {
		contract: "with theme.matchCore, the theme file is the installed core's template",
		writer: 'theme sync',
	},
	'color-literals': {
		contract: 'no CSS outside the theme file carries a color literal',
		writer: OWNER,
	},
	contrast: {
		contract:
			'the body text, links, footer text, the chips of the taxonomy dimensions and the optional colors the theme sets reach 4.5:1 on their background in both themes, the lines of the menu button 3:1 on the backing the theme gives them',
		writer: OWNER,
	},
	'css-layers': {
		contract: 'every CSS rule sits in a cascade layer and every chunk declares the order first',
		writer: OWNER,
	},
	pages: {
		contract: 'no test file sits under a pages directory of the core, a module or the site',
		writer: OWNER,
	},
	'image-files': {
		contract: 'the derivatives the site serves match its tracked release file for file',
		writer: 'images build',
	},
	'images-policy': {
		contract:
			'the release descriptor holds its schema, bytes, config digest, policy and width ladder',
		writer: 'images activate',
	},
	'images-public-config': {
		contract: 'the tracked public images config is the projection of the images section',
		writer: 'images public-init',
	},
	'images-bucket-peer': {
		contract:
			'a site whose images a bucket serves (images.publicOrigin) has the S3 SDK its bucket commands load',
		writer: OWNER,
	},
	'place-gps-bounds': {
		contract: 'the place zones parse and name only existing places',
		writer: OWNER,
	},
	content: {
		contract: 'the content parses against its schemas and holds together',
		writer: OWNER,
	},
	factcheck: {
		contract: 'the fact-check ledger holds together and the review packet is its projection',
		writer: 'content factcheck review',
	},
	skills: {
		contract:
			'the skills, agents and commit-msg hook of the core and the skills of its extensions in the site are the copies of the installed packages',
		writer: 'install',
	},
	'core-version': {
		contract:
			"the site's workflows run site.yml of the installed core, which CI installs from the lockfile and whose commit the pinned SHA is, and its extensions are at its version",
		writer: OWNER,
	},
	// the weights themselves need a build, so `dist check` compares them
	'page-budget': {
		contract: 'page-budget.yaml parses and records the CSS and JS weight of each of its pages',
		writer: 'dist budget',
	},
	'lighthouse-config': {
		contract: 'lighthouse.yaml parses: the URL groups and thresholds of Lighthouse CI',
		writer: OWNER,
	},
	'accepted-findings': {
		contract:
			'the core accepted-findings list and the optional site accepted-findings.yaml parse',
		writer: OWNER,
	},
	'migration-data': {
		contract: 'the data and the reports of an open migration phase hold no email address',
		writer: OWNER,
	},
}

// an option is `--name` (a flag), `--name <value>` or `--name <value>…` (given any number of times);
// one name takes the same form in every command
export type CommandSpec = { name: string; summary: string; options: readonly string[] }

const SITE_OPTIONS = [ROOT_OPTION]

const DIST_OPTION = '--dist <dir>'

const MASTERS_OPTION = '--masters <dir>'
const FALLBACK_OPTION = '--fallback <dir>'
const RELEASE_OPTION = '--release <id>'

export const IMAGE_COMMANDS: readonly CommandSpec[] = [
	{
		name: 'images build',
		summary: 'cut the derivatives of the photos into a release under .cache/images/releases',
		options: [
			...SITE_OPTIONS,
			MASTERS_OPTION,
			FALLBACK_OPTION,
			RELEASE_OPTION,
			'--photos <ids>',
			'--rebuild',
		],
	},
	{
		name: 'images activate',
		summary:
			'switch the release descriptor to a checked release, --recover an interrupted one, or --redigest it to the current digest',
		options: [...SITE_OPTIONS, RELEASE_OPTION, '--recover', '--redigest'],
	},
	{
		name: 'images colormode',
		summary: 'write the colorMode detected from each master into its photo',
		options: [...SITE_OPTIONS, MASTERS_OPTION, FALLBACK_OPTION],
	},
	{
		name: 'images ladder-report',
		summary: 'report the width ladder of a release, its size and its pixel replay',
		options: [...SITE_OPTIONS, RELEASE_OPTION, '--compare <id>', '--pixels'],
	},
	{
		name: 'images public-init',
		summary: 'write src/generated/images-public.json from the images section of the config',
		options: SITE_OPTIONS,
	},
	{
		name: 'images check-derivatives',
		summary: 'check the files of a release against its manifest, rights and privacy',
		options: [...SITE_OPTIONS, RELEASE_OPTION],
	},
	{
		name: 'images preview',
		summary:
			'open the site in astro dev with the photos of a release under .cache/images/releases, before it is published; changes no tracked file of the site',
		options: [...SITE_OPTIONS, RELEASE_OPTION],
	},
	{
		name: 'images sync',
		summary: 'publish a checked release to the bucket and record it in the publication ledger',
		options: [...SITE_OPTIONS, RELEASE_OPTION, '--dry-run'],
	},
	{
		name: 'images prune',
		summary: 'report the bucket objects no manifest references; deletes nothing',
		options: [...SITE_OPTIONS, RELEASE_OPTION],
	},
	{
		name: 'images check-live',
		summary:
			'check the bucket and the public origin against the release descriptor or a release',
		options: [...SITE_OPTIONS, RELEASE_OPTION],
	},
]

export const PHOTO_COMMANDS: readonly CommandSpec[] = [
	{
		name: 'photos identify',
		summary:
			'hand the photos to the matching tool of IMAGES_IDENTIFY_ROOT, then carry its decisions from data/images/photo-matches.json into the master registry',
		options: [...SITE_OPTIONS, MASTERS_OPTION, FALLBACK_OPTION],
	},
	{
		name: 'photos pending',
		summary:
			'list the temporary photos, those whose master changed or is gone and those without a picture; advisory, always exits 0',
		options: [...SITE_OPTIONS, MASTERS_OPTION, FALLBACK_OPTION],
	},
]

const KEY_OPTION = '--key <key>'
const DATE_OPTION = '--date <yyyy-mm-dd>'

export const CONTENT_COMMANDS: readonly CommandSpec[] = [
	{
		name: 'content translation-marker confirm',
		summary:
			'plan, or with --write insert, the translatedFromDigest marker of the selected translations',
		options: [...SITE_OPTIONS, '--document <collection>/<key>…', '--all', '--write'],
	},
	{
		name: 'content translation-marker compute',
		summary: 'print the digest of the reference-locale body of one document',
		options: [...SITE_OPTIONS, KEY_OPTION],
	},
	{
		name: 'content translation-marker check',
		summary: 'report each translation as current or needs-review; advisory, always exits 0',
		options: SITE_OPTIONS,
	},
	{
		name: 'content factcheck extract',
		summary:
			'seed the fact-check ledger with every document and body URL; --check fails on gaps',
		options: [...SITE_OPTIONS, '--check'],
	},
	{
		name: 'content factcheck merge',
		summary: "merge a researcher's JSON array of findings into one document of the ledger",
		options: [...SITE_OPTIONS, KEY_OPTION, '--findings <file>', DATE_OPTION],
	},
	{
		name: 'content factcheck researched',
		summary: 'stamp a document of the ledger as researched against its current text',
		options: [...SITE_OPTIONS, KEY_OPTION, DATE_OPTION],
	},
	{
		name: 'content factcheck decide',
		summary: "record the owner's decisions on findings of one document of the ledger",
		options: [...SITE_OPTIONS, KEY_OPTION, '--set <id=status>…'],
	},
	{
		name: 'content factcheck review',
		summary: 'write the review packet data/factcheck/review.md from the ledger',
		options: SITE_OPTIONS,
	},
	{
		name: 'content factcheck apply-plan',
		summary:
			'print what /factcheck-apply still has to do per finding and locale; writes nothing',
		options: [...SITE_OPTIONS, KEY_OPTION],
	},
]

// the one command that runs on a root without site.yaml
export const INIT = 'init'

export const COMMANDS: readonly CommandSpec[] = [
	{
		name: INIT,
		summary:
			'write the skeleton of a new site into a root without site.yaml, then the files the other commands generate',
		options: SITE_OPTIONS,
	},
	{
		name: 'config resolve',
		summary: 'write site.lock.yaml from the site config and the core defaults',
		options: SITE_OPTIONS,
	},
	{
		name: 'layout-tokens',
		summary: 'write the layout CSS tokens from `layout` of the site config',
		options: SITE_OPTIONS,
	},
	{
		name: 'theme sync',
		summary:
			"rewrite src/theme/theme.css from the installed core's template, for a site with theme.matchCore",
		options: SITE_OPTIONS,
	},
	{
		name: 'install',
		summary:
			"install the core's skills, agents and commit-msg hook, the AGENTS.md block and the configs of its presets",
		options: SITE_OPTIONS,
	},
	{ name: 'check', summary: 'run every gate of the site files', options: SITE_OPTIONS },
	// not a gate: the gates run before the build, this checks what the build wrote
	{
		name: 'dist check',
		summary:
			'check the built site: sitemap and page metadata, the selected CSS variants, _headers, the image host, the core classes in its CSS and the page budget; a rule of public/_redirects that breaks the redirect contract only warns, and so does a contact form without a Turnstile key unless --require-form-key is given',
		options: [...SITE_OPTIONS, DIST_OPTION, '--require-form-key'],
	},
	{
		name: 'dist budget',
		summary:
			'measure the CSS and JS weight of the pages of page-budget.yaml in the built site; with --write record it there',
		options: [...SITE_OPTIONS, DIST_OPTION, '--write'],
	},
	// not a gate: it needs the network and a deployed site
	{
		name: 'live check',
		summary:
			'check the deployed site, read-only: every sitemap URL, the redirects, an image of the media host and that the contact form rejects an empty message',
		options: [...SITE_OPTIONS, '--origin <url>', '--www', '--analytics'],
	},
	// not gates: they measure the built site in the browser, in the lighthouse job of the site's CI
	{
		name: 'lighthouse shards',
		summary:
			'print the shard numbers of lighthouse.yaml as the JSON array of the CI matrix, also into GITHUB_OUTPUT when it is set',
		options: SITE_OPTIONS,
	},
	{
		name: 'lighthouse run',
		summary:
			"run Lighthouse CI on the URLs of one shard of lighthouse.yaml against the built site, with the core's assertions, then accessibility once in each theme; accepted findings drop out of the score before assert",
		options: [...SITE_OPTIONS, '--shard <n>', DIST_OPTION],
	},
	{
		name: 'lighthouse stale',
		summary:
			'warn about accepted Lighthouse findings that matched no report of any shard; the reports directory holds the accepted-findings.json of each shard',
		options: [...SITE_OPTIONS, '--reports <dir>'],
	},
	// not a gate either: a commit message exists only in the hook and in the history
	{
		name: 'commit-msg',
		summary:
			'check a commit message, or every commit of a range, against the types and scopes of the "Commits" section of AGENTS.md',
		options: [...SITE_OPTIONS, '--file <path>', '--range <range>'],
	},
	...GATES.map((gate) => ({
		name: `check ${gate}`,
		summary: `run the ${gate} gate`,
		options: SITE_OPTIONS,
	})),
	...IMAGE_COMMANDS,
	...PHOTO_COMMANDS,
	...CONTENT_COMMANDS,
]

export const optionName = (option: string): string => option.split(' ')[0]!

// what each option means, by its name, for the API reference: one name takes one form and one
// meaning in every command that has it
export const OPTION_DESCRIPTIONS: Readonly<Record<string, string>> = {
	'--root':
		'The site root the command works on; the current directory by default. A root without `site.yaml` fails with its path, except for `init`.',
	'--help':
		'Prints the help of the command it follows, with its purpose and each option; after the words of a group, such as `images` or `content factcheck`, the commands of the group with their options; alone, every command. Runs nothing.',
	'--masters':
		"The directory of the photo masters, each found in it by its sha256; `IMAGES_MASTERS_ROOT` from the environment or the site's `.env` by default.",
	'--fallback':
		'The directory of the fallback copies, needed by the image commands only for the registry rows with the status `fallback` or `later`, and by `photos identify` for every row with a `fallback` path whose status is neither `matched` nor `excluded`; `IMAGES_FALLBACK_ROOT` by default.',
	'--release':
		'The id of a release under `.cache/images/releases/`. `images build` writes it (the UTC time by default); `images activate` (unless `--recover` or `--redigest`), `images sync` and `images ladder-report` require it; `images check-derivatives` and `images check-live` read the release of the active descriptor without it, `images preview` takes the release cut last, and `images prune` then counts only the objects the descriptor references.',
	'--photos': 'A comma-separated list of photo ids to cut; every photo by default.',
	'--rebuild':
		'Encodes every photo that has a master again, instead of taking the unchanged ones from the active release.',
	'--recover': 'Finishes or rolls back an interrupted activation.',
	'--redigest':
		"Rewrites the descriptor's `configDigest`, cut under the previous digest version of the same config, to the current one without re-encoding.",
	'--compare': 'Another release to compare the width ladder with.',
	'--pixels':
		'Replays every derivative from its master and reports the pixel differences; the photos without a master are named and not replayed.',
	'--dry-run': 'Stops at the upload plan: nothing is written to the bucket or the ledger.',
	'--document':
		'One translation to confirm, as `<collection>/<translation-key>`; may be given more than once.',
	'--all': 'Selects every translation that needs a marker.',
	'--write':
		"Writes what the command otherwise only plans: `content translation-marker confirm` inserts or refreshes the markers and formats the files with the site's Prettier config; `dist budget` records the measured weights in `page-budget.yaml`, changing only the numbers.",
	'--key': 'The translation key of one document of the fact-check ledger or of a collection.',
	'--check':
		'Writes nothing and fails when a document or a body URL has no entry in the ledger; a stale digest only warns, and a site without a ledger passes.',
	'--dist':
		'The directory of the built site, from the site root; `dist` by default. A missing directory fails.',
	'--require-form-key':
		'Fails when a contact form was built without `PUBLIC_TURNSTILE_SITE_KEY`; without the option it only warns. The CI of a site it deploys gives it.',
	'--origin':
		'The origin of another deployment of the same site to check, such as `https://<hash>.<project>.pages.dev`; `origin` of the site config by default. The URLs of the sitemap are asked for on it.',
	'--www':
		'Also checks that the `www.` host of `origin` answers one 301 to it that keeps the path and the query. Not with `--origin` of another deployment.',
	'--analytics':
		'Also checks that the home page of each locale carries exactly one Cloudflare Web Analytics beacon and that the Content Security Policy of the answer lets it load and report, as `analytics.cloudflare: true` of the site config makes it. A script of the Pages project on the domain of the site only warns: its page views are counted under `*.pages.dev`. Not for a `*.pages.dev` deployment, which the script of the domain never reaches.',
	'--shard':
		'The number of a group of `lighthouse.yaml`, from 1, as `lighthouse shards` lists them; required.',
	'--reports':
		'The directory of the Lighthouse shard artifacts, each holding `accepted-findings.json`; `lighthouse stale` reads every one.',
	'--file':
		'The file of the commit message, as a path from the current directory: the one argument git gives the `commit-msg` hook. Comment lines and everything below the scissors line are ignored, as git drops them. Takes the place of `--range`.',
	'--range':
		'Every commit of `<base>..<head>`, as `git rev-list` lists it, the message of each read whole; the commits git writes itself (merges, reverts, fixups) pass. Takes the place of `--file`.',
	'--findings':
		"A file with the researcher's JSON array of findings, as a path from the current directory.",
	'--date': 'The date to record, `yyyy-mm-dd`; today by default.',
	'--set':
		'One decision `<finding id>=<status>`, the status `open`, `accepted`, `rejected` or `deferred`; may be given more than once.',
}

export type OptionForm = 'flag' | 'value' | 'repeated'

export const optionForm = (option: string): OptionForm =>
	!option.includes(' ') ? 'flag' : option.endsWith('…') ? 'repeated' : 'value'

// the snapshot form: the bin with each command, and each command with each of its options
export const cliSurface = (): string[] =>
	[
		`${BIN} ${HELP_OPTION}`,
		...COMMANDS.flatMap(({ name, options }) => [
			`${BIN} ${name}`,
			...options.map((option) => `${BIN} ${name} ${option}`),
		]),
	].sort()

const COLUMN = 28

const ownOptions = (options: readonly string[]): string =>
	options.filter((option) => option !== ROOT_OPTION).join(' ') || '(none)'

const optionLine = (option: string): string =>
	`  ${option.padEnd(COLUMN)} ${OPTION_DESCRIPTIONS[optionName(option)]}`

// the usage line, the purpose and every option of one command, `--help` included
export const commandHelp = ({ name, summary, options }: CommandSpec): string =>
	[
		`usage: ${BIN} ${name} [${ROOT_OPTION}] [options]`,
		'',
		summary,
		'',
		'options:',
		...[...options, HELP_OPTION].map(optionLine),
	].join('\n')

// the commands of a group, `<prefix> <word>…`, with their own options; empty when no command is in it
export const groupCommands = (prefix: string): CommandSpec[] =>
	COMMANDS.filter(({ name }) => name.startsWith(`${prefix} `))

export function groupHelp(prefix: string): string {
	const commands = groupCommands(prefix)
	const repeated = commands.some(({ options }) => options.some((option) => option.endsWith('…')))
	return [
		`usage: ${BIN} ${prefix} <command> [${ROOT_OPTION}] [options]`,
		'',
		`commands of ${prefix}${repeated ? ' (… may be given more than once)' : ''}:`,
		...commands.flatMap(({ name, summary, options }) => [
			`  ${name.padEnd(COLUMN)} ${summary}`,
			...(options.some((option) => option !== ROOT_OPTION)
				? [`  ${''.padEnd(COLUMN)} options: ${ownOptions(options)}`]
				: []),
		]),
		'',
		`${BIN} ${prefix} <command> ${HELP_OPTION} describes each option of the command.`,
	].join('\n')
}

export const usage = (): string =>
	[
		`usage: ${BIN} <command> [${ROOT_OPTION}] [options]`,
		'',
		'commands:',
		...COMMANDS.map(({ name, summary }) => `  ${name.padEnd(COLUMN)} ${summary}`),
		'',
		'options:',
		`  ${ROOT_OPTION.padEnd(COLUMN)} the site root (default: the current directory)`,
		`  ${HELP_OPTION.padEnd(COLUMN)} show this help; after a command or a group, its own help`,
		'',
		'options of the images commands:',
		...IMAGE_COMMANDS.map(
			({ name, options }) => `  ${name.padEnd(COLUMN)} ${ownOptions(options)}`,
		),
		'',
		'options of the photos commands:',
		...PHOTO_COMMANDS.map(
			({ name, options }) => `  ${name.padEnd(COLUMN)} ${ownOptions(options)}`,
		),
		'',
		'options of the content commands (… may be given more than once):',
		...CONTENT_COMMANDS.map(
			({ name, options }) => `  ${name.padEnd(COLUMN)} ${ownOptions(options)}`,
		),
	].join('\n')
