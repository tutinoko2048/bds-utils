import * as path from 'node:path';
import type { Args } from 'gunshi';
import pc from 'picocolors';

import packageJson from '../../package.json' with { type: 'json' };

/** 全コマンド共通のオプション。各コマンドの `args` に展開して使う */
export const globalArgs = {
  cwd: {
    type: 'string',
    short: 'c',
    description: 'Path to the server folder (default: current directory)',
  },
  debug: {
    type: 'boolean',
    short: 'd',
    default: false,
    description: 'Enable debug mode',
  },
} as const satisfies Args;

export interface CommandOptions {
  debug: boolean;
  cwd: string;
}

export function resolveOptions(values: { cwd?: string; debug: boolean }): CommandOptions {
  return {
    cwd: path.resolve(values.cwd ?? process.cwd()),
    debug: values.debug,
  };
}

/**
 * 対話に入る前に呼ぶ。端末がないとプロンプトで止まったままになるので、
 * CI などから引数なしで呼ばれたときはここでエラーにする
 * @param hint 対話なしで使うための引数の案内
 */
export function assertInteractive(hint: string): void {
  if (process.stdin.isTTY) return;
  throw new Error(`No terminal to show the prompt in. ${hint}`);
}

/** バナー表示とエラー処理を共通化したコマンド本体のラッパー */
export async function runAction(
  options: CommandOptions,
  action: (options: CommandOptions) => Promise<void>,
  { banner = true }: { banner?: boolean } = {},
): Promise<void> {
  if (banner) console.log(pc.bold(pc.whiteBright(`bds-utils v${packageJson.version}\n`)));

  try {
    await action(options);
  } catch (error: any) {
    // プロンプトを Ctrl+C で抜けた場合
    if (error.name === 'ExitPromptError') return;

    console.error('');
    console.error(pc.red(`❌ ${error.message}`));
    if (options.debug) {
      console.error(pc.dim(pc.white('\nStack trace:')));
      console.error(pc.dim(pc.white(error.stack)));
    }
    process.exitCode = 1;
  }
}
