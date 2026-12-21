import * as path from 'node:path';
import pc from 'picocolors';
import { confirm } from '@inquirer/prompts';
import type { ArgValues } from 'gunshi';
import { BedrockServer } from '../server';
import { resolveWorld, selectWorldPrompt } from '../prompts';
import type { restoreLevelDatArgs } from './args';
import { assertInteractive, type CommandOptions } from './shared';

export default async function restoreLevelDat(
  { cwd }: CommandOptions,
  // can be an empty object when opened from the interactive menu
  { world: worldName, yes }: Partial<ArgValues<typeof restoreLevelDatArgs>>,
): Promise<void> {
  console.log(pc.bold(pc.blue('🔄  Level.dat Restorer')));

  if (!yes) assertInteractive('Pass --yes to restore without confirmation.');

  const server = new BedrockServer(cwd);

  const world = yes ? resolveWorld(server, worldName) : await selectWorldPrompt(server, worldName);

  if (!yes) {
    const res = await confirm({
      message: `Are you sure to restore level.dat in world: ${pc.yellow(world.displayName)} ${pc.reset(`(${path.relative(cwd, world.worldPath)})`)} ?`,
    });

    if (!res) {
      console.log(pc.red('Action aborted.'));
      return;
    }
  }

  world.levelDat.restore();

  console.log();
  console.log(pc.green('Successfully restored level.dat!'));
}
