import {
	type ContentEntry,
	hasSurfaceMedia,
	type ReleaseDescriptor,
} from '@picasso-ai/astrum-scena/migration'

import { REQUIRED_ACTIVE_ROLES } from './decisions.ts'
import type { PhotoData } from './site.ts'

// a published photo renders its `<img>` from the active image descriptor, so publishing a photo
// whose image (or a required surface role) is missing there would ship a broken page
export function buildActivePhotoRoles(descriptor: ReleaseDescriptor): Map<string, Set<string>> {
	const roles = new Map<string, Set<string>>()
	for (const id of Object.keys(descriptor.manifest.photos)) {
		const available = new Set<string>()
		if (hasSurfaceMedia(descriptor.manifest, id, 'footerThumb')) available.add('thumbnail')
		if (hasSurfaceMedia(descriptor.manifest, id, 'portfolioCard')) available.add('grid')
		if (hasSurfaceMedia(descriptor.manifest, id, 'photoPrimary')) available.add('viewer')
		if (hasSurfaceMedia(descriptor.manifest, id, 'bannerHero')) available.add('hero')
		roles.set(id, available)
	}
	return roles
}

// fail-closed and reports every violation at once; unlisted published photos must be covered too
export function assertPublishedMediaCovered(
	photos: readonly ContentEntry<PhotoData>[],
	activePhotoRoles: ReadonlyMap<string, ReadonlySet<string>>,
): void {
	const problems: string[] = []
	for (const photo of photos) {
		if (photo.data.status !== 'published') continue
		const roles = activePhotoRoles.get(photo.id)
		if (!roles) {
			problems.push(
				`published photo "${photo.id}" is absent from the active image descriptor`,
			)
			continue
		}
		const missing = REQUIRED_ACTIVE_ROLES.filter((role) => !roles.has(role))
		if (missing.length > 0) {
			problems.push(
				`published photo "${photo.id}" is missing required surface roles: ${missing.join(', ')}`,
			)
		}
	}
	if (problems.length > 0) {
		throw new Error(
			`Published media exceed the active image descriptor:\n${problems
				.map((problem) => `  - ${problem}`)
				.join('\n')}`,
		)
	}
}
