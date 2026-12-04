import { cli } from 'gunshi';
import { updaterCommand } from './command';
import packageJson from '../package.json';

/**
 * `bds-updater` のエントリーポイント。終了コードを返す。
 * 他のCLIに組み込む場合は `runUpdater` か `updaterCommand` を使うこと
 */
export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  await cli(argv, updaterCommand, {
    name: 'bds-updater',
    version: packageJson.version,
    description: updaterCommand.description,
  });
  return Number(process.exitCode ?? 0);
}
