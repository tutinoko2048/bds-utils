import { runUpdater } from '@bds-utils/updater-core';

export async function serverUpdater(cwd: string, debug = false): Promise<void> {
  const status = await runUpdater({ cwd, debug });
  if (status !== 0) process.exitCode = status;
}
