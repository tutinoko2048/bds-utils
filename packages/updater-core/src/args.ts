// DO NOT import anything except types to avoid loading updater-core logic
import type { Args } from 'gunshi';

export const installArgs = {
  target: {
    type: 'positional',
    required: false,
    description:
      'Version to install: "stable" (alias: "latest"), "preview" or a version number such as 1.21.130.4 (omit to choose interactively)',
  },
  yes: {
    type: 'boolean',
    short: 'y',
    default: false,
    description: 'Skip all confirmations and accept the EULA (requires a version to install)',
  },
  force: {
    type: 'boolean',
    default: false,
    description: 'Reinstall even if the version is already installed',
  },
  allowDowngrade: {
    type: 'boolean',
    toKebab: true,
    default: false,
    description: 'Install a version older than the installed one without confirmation',
  },
} as const satisfies Args;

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
  ...installArgs,
} as const satisfies Args;
