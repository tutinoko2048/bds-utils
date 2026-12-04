import { define } from 'gunshi';
import { runUpdater } from './updater';

export const updaterArgs = {
  cwd: {
    type: 'string',
    short: 'c',
    description: 'Set the working directory (default: current directory)',
  },
  debug: {
    type: 'boolean',
    default: false,
    description: 'Enable debug mode',
  },
} as const;

export const updaterCommand = define({
  name: 'bds-updater',
  description: 'Update and manage Minecraft Bedrock Dedicated Server',
  args: updaterArgs,
  examples: [
    'bds-updater',
    'bds-updater --cwd /path/to/server',
    'bds-updater -c "C:\\MinecraftServer" --debug',
  ].join('\n'),
  run: async (ctx) => {
    const status = await runUpdater({
      cwd: ctx.values.cwd ?? process.cwd(),
      debug: ctx.values.debug,
    });
    if (status !== 0) process.exitCode = status;
  },
});
