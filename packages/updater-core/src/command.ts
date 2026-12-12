import { define } from 'gunshi';
import { updaterArgs } from './args';
import { runUpdater } from './updater';

export const updaterCommand = define({
  name: 'bds-updater',
  description: 'Update and manage Minecraft Bedrock Dedicated Server',
  args: updaterArgs,
  examples: [
    'bds-updater',
    'bds-updater --cwd /path/to/server',
    'bds-updater -c "C:\\MinecraftServer" --debug',
    'bds-updater stable --yes',
    'bds-updater 1.21.130.4 -y -c /path/to/server',
  ].join('\n'),
  run: async (ctx) => {
    const status = await runUpdater({
      cwd: ctx.values.cwd ?? process.cwd(),
      debug: ctx.values.debug,
      target: ctx.values.target,
      yes: ctx.values.yes,
      force: ctx.values.force,
      allowDowngrade: ctx.values.allowDowngrade,
    });
    if (status !== 0) process.exitCode = status;
  },
});
