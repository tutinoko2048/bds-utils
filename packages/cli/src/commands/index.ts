import { lazy } from 'gunshi';
import { globalArgs, resolveOptions, runAction, type CommandOptions } from './shared';

export interface Tool {
  /** サブコマンド名。実装は同名のファイル (`./<name>.ts`) に置く */
  name: string;
  /** 対話メニューでの表示名 */
  title: string;
  description: string;
  /** 実装は選ばれたときに初めて読み込む */
  load: () => Promise<{ default: (options: CommandOptions) => Promise<void> }>;
}

/** サブコマンドと対話メニューの両方がこの一覧から作られる */
export const tools: Tool[] = [
  {
    name: 'update',
    title: '🚀  Server Updater',
    description: 'Update or switch the version of Bedrock Server',
    load: () => import('./update'),
  },
  {
    name: 'addon',
    title: '📦  Addon Manager',
    description: 'Manage addons for Bedrock Server',
    load: () => import('./addon'),
  },
  {
    name: 'world-settings',
    title: '🌏  World Settings Editor',
    description: 'Edit world settings and experimental features',
    load: () => import('./world-settings'),
  },
  {
    name: 'permissions',
    title: '📜  Script Permissions Editor',
    description: 'Edit allowed script modules in config/default/permissions.json',
    load: () => import('./permissions'),
  },
  {
    name: 'restore-leveldat',
    title: '🔄  Level.dat Restorer',
    description: 'Restore the level.dat file from level.dat_old',
    load: () => import('./restore-leveldat'),
  },
];

function toCommand(tool: Tool) {
  return lazy(
    async () => {
      const { default: run } = await tool.load();
      return (ctx) => runAction(resolveOptions(ctx.values), run);
    },
    {
      name: tool.name,
      description: tool.description,
      args: globalArgs,
    },
  );
}

export const subCommands = Object.fromEntries(tools.map((tool) => [tool.name, toCommand(tool)]));
