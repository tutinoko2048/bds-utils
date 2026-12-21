import { define } from 'gunshi';
import { globalArgs, resolveOptions, runAction, type CommandOptions } from './shared';
import { tools, type Tool } from './index';

/** サブコマンドなしで起動したときの対話メニュー */
export const menuCommand = define({
  name: 'bds-utils',
  description: 'Utility CLI for Bedrock Dedicated Server',
  args: globalArgs,
  examples: [
    'bds-utils',
    'bds-utils --cwd /path/to/server',
    'bds-utils -c /path/to/server update',
    'bds-utils -c /path/to/server world-settings --enable gametest',
  ].join('\n'),
  run: (ctx) => runAction(resolveOptions(ctx.values), selectTool),
});

async function selectTool(options: CommandOptions): Promise<void> {
  // --help や --version では不要なので、メニューを出すときだけ読み込む
  const { select } = await import('@inquirer/prompts');
  const tool = await select<Tool | null>({
    message: 'Select a tool to use:',
    choices: [
      ...tools.map((tool) => ({
        name: tool.title,
        description: tool.description,
        value: tool,
      })),
      {
        name: '❌  Exit',
        description: 'Exit this program',
        value: null,
      },
    ],
  });
  if (!tool) return;

  console.log();

  const { default: run } = await tool.load();
  await run(options, {});
}
