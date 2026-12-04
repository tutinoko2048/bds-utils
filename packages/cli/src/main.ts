#!/usr/bin/env node

import * as path from 'node:path';
import { cli, define } from 'gunshi';
import { select } from '@inquirer/prompts';
import pc from 'picocolors';
import {
  worldSettingsEditor,
  serverUpdater,
  levelDatRestorer,
  addonManager,
  scriptPermissionsEditor,
} from './tools';

import packageJson from '../package.json' with { type: 'json' };

const command = define({
  name: 'bds-utils',
  description: 'Utility CLI for Bedrock Dedicated Server',
  args: {
    cwd: {
      type: 'string',
      short: 'c',
      description: 'Set the working directory (default: current directory)',
    },
    debug: {
      type: 'boolean',
      short: 'd',
      default: false,
      description: 'Enable debug mode',
    },
  },
  run: async (ctx) => {
    const options: CommandOptions = {
      cwd: path.resolve(ctx.values.cwd ?? process.cwd()),
      debug: ctx.values.debug,
    };

    console.log(pc.bold(pc.whiteBright(`bds-utils v${packageJson.version}\n`)));

    try {
      await selectTool(options);
    } catch (error: any) {
      if (error.name === 'ExitPromptError') {
        process.exit(0);
      }

      console.error('');
      console.error(pc.red(`❌ ${error.message}`));
      if (options.debug) {
        console.error(pc.dim(pc.white('\nStack trace:')));
        console.error(pc.dim(pc.white(error.stack)));
      }
    }
  },
});

await cli(process.argv.slice(2), command, {
  name: 'bds-utils',
  version: packageJson.version,
  description: command.description,
});

async function selectTool(options: CommandOptions): Promise<void> {
  const tool = await select({
    message: 'Select a tool to use:',
    choices: [
      {
        name: '🚀  Server Updater',
        description: 'Update or switch the version of Bedrock Server',
        value: serverUpdater,
      },
      {
        name: '📦  Addon Manager',
        description: 'Manage addons for Bedrock Server',
        value: addonManager,
      },
      {
        name: '🌏  World Settings Editor',
        description: 'Edit world settings and experimental features',
        value: worldSettingsEditor,
      },
      {
        name: '📜  Script Permissions Editor',
        description: 'Edit allowed script modules in config/default/permissions.json',
        value: scriptPermissionsEditor,
      },
      {
        name: '🔄  Level.dat Restorer',
        description: 'Restore the level.dat file from level.dat_old',
        value: levelDatRestorer,
      },
      {
        name: '❌  Exit',
        description: 'Exit this program',
        value: () => process.exit(),
      },
    ],
  });

  console.log();

  await tool(options.cwd, options.debug);
}

export interface CommandOptions {
  debug: boolean;
  cwd: string;
}
