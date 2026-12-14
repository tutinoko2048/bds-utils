import { runUpdater } from '@bds-utils/updater-core';
import type { installArgs } from '@bds-utils/updater-core/args';
import type { ArgValues } from 'gunshi';
import type { CommandOptions } from './shared';

export default async function update(
  { cwd, debug }: CommandOptions,
  // can be an empty object when opened from the interactive menu
  { target, yes, force, allowDowngrade }: Partial<ArgValues<typeof installArgs>>,
): Promise<void> {
  const status = await runUpdater({ cwd, debug, target, yes, force, allowDowngrade });
  if (status !== 0) process.exitCode = status;
}
