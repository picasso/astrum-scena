import { loadImageConfig } from '../../../lib/images/build/config.ts'
import type { CliContext } from '../../context.ts'
import { loadS3Module } from '../s3-client.ts'

// a site whose derivatives a bucket serves (`images.publicOrigin`) has the S3 SDK its bucket commands
// load, so a missing peer fails here rather than in the live check of CI; a site that serves them
// itself needs none
export async function checkImagesBucketPeer(context: CliContext): Promise<number> {
	const { publicOrigin } = loadImageConfig(context.root)
	if (publicOrigin === undefined) {
		context.out('check images-bucket-peer OK')
		context.out('  no bucket: images.publicOrigin is unset')
		return 0
	}
	try {
		await loadS3Module(context.importS3)
	} catch (error) {
		context.err(
			`check images-bucket-peer FAIL: images.publicOrigin ${publicOrigin} is a bucket; ${(error as Error).message}`,
		)
		return 1
	}
	context.out('check images-bucket-peer OK')
	context.out(`  bucket: ${publicOrigin}`)
	return 0
}
