import * as fs from 'node:fs';
import * as path from 'node:path';
import * as jsonc from 'jsonc-parser';
import { checkbox, input, Separator } from '@inquirer/prompts';
import figures from '@inquirer/figures';
import pc from 'picocolors';
import type { ArgValues } from 'gunshi';
import { tryReadFileSync } from '../util';
import type { permissionsArgs } from './args';
import { assertInteractive, type CommandOptions } from './shared';

const CUSTOM_MODULES_CHOICE = '__custom_modules__';

interface PermissionsJson {
  allowed_modules?: string[];
}

// Last updated: 2026/11/02
const knownModules: string[] = [
  '@minecraft/server',
  '@minecraft/server-ui',
  '@minecraft/server-admin',
  '@minecraft/server-net',
  '@minecraft/server-gametest',
  '@minecraft/server-editor',
  '@minecraft/server-graphics',
  '@minecraft/debug-utilities',
  '@minecraft/diagnostics',
  '@minecraft/common',
];

export default async function permissions(
  { cwd }: CommandOptions,
  // can be an empty object when opened from the interactive menu
  { allow, deny }: Partial<ArgValues<typeof permissionsArgs>>,
): Promise<void> {
  console.log(pc.bold(pc.green('📜  Script Permissions Editor')));

  const filePath = path.join(cwd, 'config', 'default', 'permissions.json');
  const content = tryReadFileSync(filePath);
  const permissions: PermissionsJson = content ? (jsonc.parse(content) ?? {}) : {};
  const allowedModules = new Set(permissions.allowed_modules ?? []);

  const allowed_modules =
    allow || deny
      ? applyChanges([...allowedModules], allow ?? [], deny ?? [])
      : await askModules(allowedModules);

  const added = allowed_modules.filter((name) => !allowedModules.has(name));
  const removed = [...allowedModules].filter((name) => !allowed_modules.includes(name));

  console.log();
  // compare as sets: the order of the choices may differ from the file's
  if (!added.length && !removed.length) {
    console.log(pc.dim('No changes'));
    return;
  }
  for (const name of added) console.log(pc.greenBright(`+ ${name}`));
  for (const name of removed) console.log(pc.redBright(`- ${name}`));

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, updateAllowedModules(content, allowed_modules));

  console.log();
  console.log(pc.green('Successfully updated config/default/permissions.json!'));
}

/** Rewrite only "allowed_modules", keeping the comments and formatting of the rest of the file */
function updateAllowedModules(content: string | undefined, allowed_modules: string[]): string {
  if (!content?.trim()) return `${JSON.stringify({ allowed_modules }, null, 2)}\n`;

  const edits = jsonc.modify(content, ['allowed_modules'], allowed_modules, {
    formattingOptions: {
      insertSpaces: true,
      tabSize: 2,
      eol: content.includes('\r\n') ? '\r\n' : '\n',
    },
  });
  return jsonc.applyEdits(content, edits);
}

/** 指定されたモジュールだけを足し引きする。並びは今のまま、足すものは後ろに付ける */
function applyChanges(current: string[], allow: string[], deny: string[]): string[] {
  const both = allow.filter((name) => deny.includes(name));
  if (both.length) throw new Error(`Both --allow and --deny are given for: ${both.join(', ')}`);

  for (const name of allow) {
    if (!knownModules.includes(name)) {
      console.warn(pc.yellow(`${figures.warning}  Unknown module: ${name} (added anyway)`));
    }
  }

  return [...new Set([...current, ...allow])].filter((name) => !deny.includes(name));
}

async function askModules(allowedModules: Set<string>): Promise<string[]> {
  assertInteractive('Pass --allow or --deny to edit permissions without prompts.');

  // modules only in permissions.json come after the known ones
  const modules = [...new Set([...knownModules, ...allowedModules])];

  const checkedModules = await checkbox({
    message: 'Check script modules to allow:',
    choices: [
      ...modules.map((name) => ({
        name,
        value: name,
        checked: allowedModules.has(name),
      })),
      new Separator(pc.whiteBright('--- Other ---')),
      {
        name: 'Add custom modules...',
        value: CUSTOM_MODULES_CHOICE,
        checked: false,
      },
    ],
    theme: {
      icon: {
        checked: ` ${pc.green(figures.tick)} `,
        unchecked: ` ${pc.red(figures.cross)} `,
      },
    },
    loop: false,
    pageSize: modules.length + 3,
  });

  const customModules = checkedModules.includes(CUSTOM_MODULES_CHOICE)
    ? (await input({ message: 'Module names to allow (comma-separated):' }))
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
    : [];

  return [
    ...new Set([
      ...checkedModules.filter((name) => name !== CUSTOM_MODULES_CHOICE),
      ...customModules,
    ]),
  ];
}
