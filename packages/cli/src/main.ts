#!/usr/bin/env node

import { cli } from 'gunshi';
import completion from '@gunshi/plugin-completion';
import { menuCommand } from './commands/menu';
import { subCommands } from './commands/tools';

import packageJson from '../package.json' with { type: 'json' };

await cli(process.argv.slice(2), menuCommand, {
  name: 'bds-utils',
  version: packageJson.version,
  description: menuCommand.description,
  subCommands,
  plugins: [completion()],
});
