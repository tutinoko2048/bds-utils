import { main } from '@bds-utils/updater-core';

export async function serverUpdater(cwd: string, debug = false): Promise<void> {
  await main({ cwd, debug });
}
