import { lazy } from 'gunshi';
import { globalArgs, resolveOptions, runAction, type CommandOptions } from './shared';

type ToolRunner = (options: CommandOptions) => Promise<void>;

export interface Tool {
  /** サブコマンド名 */
  name: string;
  /** 対話メニューでの表示名 */
  title: string;
  description: string;
  /** 実装は選ばれたときに初めて読み込む */
  load: () => Promise<ToolRunner>;
}

/** サブコマンドと対話メニューの両方がこの一覧から作られる */
export const tools: Tool[] = [
  {
    name: 'update',
    title: '🚀  Server Updater',
    description: 'Update or switch the version of Bedrock Server',
    load: async () => {
      const { serverUpdater } = await import('../tools/server-updater');
      return ({ cwd, debug }) => serverUpdater(cwd, debug);
    },
  },
  {
    name: 'addon',
    title: '📦  Addon Manager',
    description: 'Manage addons for Bedrock Server',
    load: async () => {
      const { addonManager } = await import('../tools/addon-manager');
      return ({ cwd }) => addonManager(cwd);
    },
  },
  {
    name: 'world-settings',
    title: '🌏  World Settings Editor',
    description: 'Edit world settings and experimental features',
    load: async () => {
      const { worldSettingsEditor } = await import('../tools/world-settings-editor');
      return ({ cwd }) => worldSettingsEditor(cwd);
    },
  },
  {
    name: 'permissions',
    title: '📜  Script Permissions Editor',
    description: 'Edit allowed script modules in config/default/permissions.json',
    load: async () => {
      const { scriptPermissionsEditor } = await import('../tools/script-permissions-editor');
      return ({ cwd }) => scriptPermissionsEditor(cwd);
    },
  },
  {
    name: 'restore-leveldat',
    title: '🔄  Level.dat Restorer',
    description: 'Restore the level.dat file from level.dat_old',
    load: async () => {
      const { levelDatRestorer } = await import('../tools/leveldat-restorer');
      return ({ cwd }) => levelDatRestorer(cwd);
    },
  },
];

function toCommand(tool: Tool) {
  return lazy(
    async () => {
      const run = await tool.load();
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
