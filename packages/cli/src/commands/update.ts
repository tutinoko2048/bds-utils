import { runUpdater } from '@bds-utils/updater-core';
import type { CommandOptions } from './shared';

export default async function update({ cwd, debug }: CommandOptions): Promise<void> {
  const status = await runUpdater({ cwd, debug });
  if (status !== 0) process.exitCode = status;
}
