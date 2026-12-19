import { z } from 'astro/zod'

import { assertSchemaVersion } from '../config/schema-version.ts'
import { validate } from '../config/yaml-file.ts'

// lighthouse CI on the built site: the site names its URL paths in groups, one shard of its CI each,
// and the six thresholds in `lighthouse.yaml`; the core sets what the site cannot: the performance and
// accessibility scores, CLS and TBT fail the run, LCP and FCP only warn, and every assertion reads the
// median of its own value over three runs: lhci's default takes the best run, and its `median-run`
// still takes the best run for category scores and one representative run for the metrics

export const LIGHTHOUSE_PATH = 'lighthouse.yaml'
export const LIGHTHOUSE_RUNS = 3
export const LIGHTHOUSE_AGGREGATION = 'median'
// lhci serves the static build itself and rewrites this host and its own port into each URL
export const LIGHTHOUSE_HOST = 'http://localhost'
// where lhci writes its runs, under the directory it runs in, and the reports beside them
export const LIGHTHOUSE_OUTPUT_DIR = '.lighthouseci'
export const LIGHTHOUSE_REPORTS_DIR = `${LIGHTHOUSE_OUTPUT_DIR}/reports`

// a URL path of the build, `/` or `/<segment>/…/`, with no `.` or `..` segment, query or fragment
const URL_PATH = /^\/(?:(?!\.{1,2}\/)[^/\s?#]+\/)*$/

const score = (description: string) => z.number().gt(0).lte(1).meta({ description })
const limit = (description: string) => z.number().positive().meta({ description })

const thresholdsSchema = z
	.object({
		performance: score('The lowest median performance score of three runs, in (0, 1]; fails.'),
		accessibility: score(
			'The lowest median accessibility score of three runs, in (0, 1]; fails.',
		),
		cls: limit('The highest median Cumulative Layout Shift of three runs; fails.'),
		tbt: limit('The highest median Total Blocking Time of three runs, in ms; fails.'),
		lcp: limit('The highest median Largest Contentful Paint of three runs, in ms; only warns.'),
		fcp: limit('The highest median First Contentful Paint of three runs, in ms; only warns.'),
	})
	.strict()

export const lighthouseConfigSchema = z
	.object({
		schemaVersion: z.literal(1).meta({
			description:
				'The version of the file format; the core rejects a missing or unsupported one.',
		}),
		groups: z
			.array(
				z
					.array(
						z
							.string()
							.regex(URL_PATH, 'a URL path like /en/articles/x/')
							.meta({ description: 'A URL path of the build, `/<segment>/…/`.' }),
					)
					.min(1)
					.meta({ description: 'The URL paths of one shard, at least one.' }),
			)
			.min(1)
			.superRefine((groups, context) => {
				const seen = new Set<string>()
				groups.forEach((paths, group) =>
					paths.forEach((urlPath, index) => {
						if (seen.has(urlPath))
							context.addIssue({
								code: 'custom',
								message: `${urlPath} is listed twice`,
								path: [group, index],
							})
						seen.add(urlPath)
					}),
				)
			})
			.meta({
				description:
					'The URL paths Lighthouse measures, in groups: each group is one job of the CI, so a slow page pairs with a fast one. A path appears once.',
			}),
		thresholds: thresholdsSchema.meta({
			description:
				'The numbers of the assertions; their levels, the median and the three runs are set by the core.',
		}),
	})
	.strict()
	.meta({
		description:
			'The pages and thresholds of Lighthouse CI, which the `lighthouse` job of the site workflow runs on the build of `gates` before a deploy.',
	})

export type LighthouseConfig = z.infer<typeof lighthouseConfigSchema>

export function parseLighthouseConfig(raw: unknown, filePath = LIGHTHOUSE_PATH): LighthouseConfig {
	assertSchemaVersion(raw, filePath, lighthouseConfigSchema)
	return validate(lighthouseConfigSchema, raw, filePath)
}

// the shard numbers of the CI matrix, from 1
export const lighthouseShards = (config: LighthouseConfig): number[] =>
	config.groups.map((_, index) => index + 1)

const assertion = (
	level: 'error' | 'warn',
	option: 'minScore' | 'maxNumericValue',
	value: number,
) => [level, { [option]: value, aggregationMethod: LIGHTHOUSE_AGGREGATION }] as const

// the lhci config of one shard: its URLs against the build in `dist`, the core's levels with the
// site's numbers, and the reports kept on disk, never uploaded to a public storage
export function lhciConfig(config: LighthouseConfig, shard: number, dist: string) {
	const paths = config.groups[shard - 1]
	if (paths === undefined)
		throw new Error(
			`shard ${shard} is not in ${LIGHTHOUSE_PATH}; its shards: ${lighthouseShards(config).join(', ')}`,
		)
	const { thresholds } = config
	return {
		ci: {
			collect: {
				staticDistDir: dist,
				url: paths.map((urlPath) => `${LIGHTHOUSE_HOST}${urlPath}`),
				numberOfRuns: LIGHTHOUSE_RUNS,
			},
			assert: {
				assertions: {
					'categories:performance': assertion(
						'error',
						'minScore',
						thresholds.performance,
					),
					'categories:accessibility': assertion(
						'error',
						'minScore',
						thresholds.accessibility,
					),
					'cumulative-layout-shift': assertion(
						'error',
						'maxNumericValue',
						thresholds.cls,
					),
					'total-blocking-time': assertion('error', 'maxNumericValue', thresholds.tbt),
					'largest-contentful-paint': assertion(
						'warn',
						'maxNumericValue',
						thresholds.lcp,
					),
					'first-contentful-paint': assertion('warn', 'maxNumericValue', thresholds.fcp),
				},
			},
			upload: { target: 'filesystem', outputDir: LIGHTHOUSE_REPORTS_DIR },
		},
	}
}
