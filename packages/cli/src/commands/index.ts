import { lazy, type Args } from 'gunshi';
import { installArgs } from '@bds-utils/updater-core/args';
import {
  addonArgs,
  permissionsArgs,
  restoreLevelDatArgs,
  statusArgs,
  worldSettingsArgs,
} from './args';
import { globalArgs, resolveOptions, runAction, type CommandOptions } from './shared';

export interface Tool {
  /** サブコマンド名。実装は同名のファイル (`./<name>.ts`) に置く */
  name: string;
  /** 対話メニューでの表示名 */
  title: string;
  description: string;
  /** `globalArgs` に加えて受け付ける引数。対話メニューから開いたときは指定なしで呼ばれる */
  args?: Args;
  /**
   * 実装は選ばれたときに初めて読み込む。
   * 各実装が自分の引数の型で `values` を受け取れるよう、`default` はメソッド記法で書く
   */
  load: () => Promise<{
    default(this: void, options: CommandOptions, values: Record<string, unknown>): Promise<void>;
  }>;
}

/** サブコマンドと対話メニューの両方がこの一覧から作られる */
export const tools: Tool[] = [
  {
    name: 'update',
    title: '🚀  Server Updater',
    description: 'Update or switch the version of Bedrock Server',
    args: installArgs,
    load: () => import('./update'),
  },
  {
    name: 'addon',
    title: '📦  Addon Manager',
    description: 'Manage addons for Bedrock Server',
    args: addonArgs,
    load: () => import('./addon'),
  },
  {
    name: 'world-settings',
    title: '🌏  World Settings Editor',
    description: 'Edit world settings and experimental features',
    args: worldSettingsArgs,
    load: () => import('./world-settings'),
  },
  {
    name: 'permissions',
    title: '📜  Script Permissions Editor',
    description: 'Edit allowed script modules in config/default/permissions.json',
    args: permissionsArgs,
    load: () => import('./permissions'),
  },
  {
    name: 'restore-leveldat',
    title: '🔄  Level.dat Restorer',
    description: 'Restore the level.dat file from level.dat_old',
    args: restoreLevelDatArgs,
    load: () => import('./restore-leveldat'),
  },
  {
    name: 'status',
    title: '🔎  Server Status',
    description: 'Show the version, enabled packs, experiments and allowed script modules',
    args: statusArgs,
    load: () => import('./status'),
  },
];

function toCommand(tool: Tool) {
  return lazy(
    async () => {
      const { default: run } = await tool.load();
      return (ctx) =>
        runAction(resolveOptions(ctx.values), (options) => run(options, ctx.values), {
          // 標準出力を JSON だけにする
          banner: !('json' in ctx.values && ctx.values.json),
        });
    },
    {
      name: tool.name,
      description: tool.description,
      args: { ...globalArgs, ...tool.args },
    },
  );
}

export const subCommands = Object.fromEntries(tools.map((tool) => [tool.name, toCommand(tool)]));
