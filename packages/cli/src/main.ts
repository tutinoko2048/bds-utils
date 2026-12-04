#!/usr/bin/env node

import * as path from 'node:path';
import { Command } from 'commander';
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

const program = createProgram();
program.parse(process.argv);

const { cwd, debug } = program.opts();
const options: CommandOptions = {
  cwd: path.resolve(cwd),
  debug,
};

console.log(pc.bold(pc.whiteBright(`bds-utils v${packageJson.version}\n`)));

// console.debug(options);
try {
  await selectTool();
} catch (error: any) {
  if (error.name === 'ExitPromptError') {
    process.exit(0);
  }

  console.error('');
  console.error(pc.red(`❌ ${error.message}`));
  if (debug) {
    console.error(pc.dim(pc.white('\nStack trace:')));
    console.error(pc.dim(pc.white(error.stack)));
  }
}

async function selectTool(): Promise<void> {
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

function createProgram() {
  const command = new Command()
    .name('bds-utils')
    .description('Utility CLI for Bedrock Dedicated Server')
    .version(packageJson.version, '-v --version')
    .helpOption('-h, --help', 'Show this help message')
    .option('-d, --debug', 'Enable debug mode')
    .option('-c, --cwd <path>', 'Set the working directory', process.cwd());

  return command;
}
