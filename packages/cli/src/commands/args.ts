// --help で実装を読み込まないよう、ここには型以外を import しない
import type { Args } from 'gunshi';

const worldArg = {
  type: 'string',
  short: 'w',
  description: 'Folder name of the world under worlds/ (default: level-name in server.properties)',
} as const;

export const permissionsArgs = {
  allow: {
    type: 'string',
    multiple: true,
    description: 'Add a module to allowed_modules (can be repeated)',
  },
  deny: {
    type: 'string',
    multiple: true,
    description: 'Remove a module from allowed_modules (can be repeated)',
  },
} as const satisfies Args;

export const worldSettingsArgs = {
  world: worldArg,
  enable: {
    type: 'string',
    multiple: true,
    description:
      'Turn on an experiment by its key in level.dat, such as gametest for Beta APIs (can be repeated)',
  },
  disable: {
    type: 'string',
    multiple: true,
    description: 'Turn off an experiment by its key in level.dat (can be repeated)',
  },
  education: {
    type: 'boolean',
    negatable: true,
    description: 'Turn on Minecraft Education features',
  },
} as const satisfies Args;

export const addonArgs = {
  world: worldArg,
  enable: {
    type: 'string',
    multiple: true,
    description:
      'Enable a behavior or resource pack by its path or UUID, added after the enabled packs (can be repeated)',
  },
  disable: {
    type: 'string',
    multiple: true,
    description: 'Disable a behavior or resource pack by its path or UUID (can be repeated)',
  },
} as const satisfies Args;

export const statusArgs = {
  world: worldArg,
  json: {
    type: 'boolean',
    default: false,
    description: 'Print the status as JSON',
  },
} as const satisfies Args;

export const restoreLevelDatArgs = {
  world: worldArg,
  yes: {
    type: 'boolean',
    short: 'y',
    default: false,
    description: 'Restore without confirmation',
  },
} as const satisfies Args;
