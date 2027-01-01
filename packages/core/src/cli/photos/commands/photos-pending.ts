import type { CliContext } from '../../context.ts'
import { runImageCommand } from '../../images/commands/image-command.ts'
import { IDENTIFY_COMMAND } from '../../images/release-plan.ts'
import { pendingPhotos } from '../pending.ts'

const NAME = 'photos pending'

export function photosPending(context: CliContext): Promise<number> {
	return runImageCommand(context, NAME, async () => {
		const { lines, isComplete } = await pendingPhotos(context)
		if (lines.length > 0) {
			context.out(NAME)
			for (const line of lines) context.out(line)
			context.out(`  run ${IDENTIFY_COMMAND} to match their masters`)
		} else if (isComplete) context.out(`${NAME}: no photo waits`)
		return 0
	})
}
