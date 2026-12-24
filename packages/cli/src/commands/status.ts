import * as fs from 'node:fs';
import * as path from 'node:path';
import { CacheManager } from '@bds-utils/updater-core';
import type { CompoundTag } from '@serenityjs/nbt';
import pc from 'picocolors';
import type { ArgValues } from 'gunshi';
import { type AddonType, BedrockServer, Permissions, type World } from '../server';
import { findWorld } from '../prompts';
import { normalizeVersion } from '../util';
import type { statusArgs } from './args';
import type { CommandOptions } from './shared';
import {
  EDUCATION_FEATURE_KEY,
  formatExperiment,
  ignoredExperimentsKey,
  isFlagOn,
} from './world-settings';

interface PackStatus {
  uuid: string;
  /** 有効にしたバージョン */
  version: string;
  /** 置いてあるパックのバージョン。同じ UUID のパックがなければ、name と path も含めて null */
  installedVersion: string | null;
  name: string | null;
  path: string | null;
}

interface WorldStatus {
  /** worlds/ の下のフォルダ名 */
  folder: string;
  name: string | null;
  /** 有効な実験機能の、level.dat でのキー */
  experiments: string[];
  education: boolean;
  /** 有効なパック。適用される順 */
  behaviorPacks: PackStatus[];
  resourcePacks: PackStatus[];
}

/** `--json` の出力。スクリプトから読まれるので、キーを変えるときは互換性に注意する */
export interface ServerStatus {
  serverPath: string;
  /** bds-updater で入れたバージョン。ほかの方法で入れた鯖では null */
  version: string | null;
  /** まだワールドがなければ null */
  world: WorldStatus | null;
  allowedModules: string[];
}

/** 今の状態を表示する。ファイルは何も変えない */
export default async function status(
  { cwd }: CommandOptions,
  // can be an empty object when opened from the interactive menu
  { world: worldName, json }: Partial<ArgValues<typeof statusArgs>>,
): Promise<void> {
  const server = new BedrockServer(cwd);
  // 一度も起動していない鯖でも、ワールド以外は見られるようにする
  const hasWorld = worldName !== undefined || server.worlds.getWorlds().length > 0;

  const result: ServerStatus = {
    serverPath: cwd,
    version: readVersion(cwd),
    world: hasWorld ? await readWorld(cwd, findWorld(server, worldName)) : null,
    allowedModules: new Permissions(cwd).allowedModules,
  };

  if (json) console.log(JSON.stringify(result, null, 2));
  else printStatus(result);
}

function readVersion(serverPath: string): string | null {
  const cache = new CacheManager(serverPath);
  // load() はファイルがないと作ってしまう
  if (!fs.existsSync(cache.cacheFile)) return null;
  cache.load();
  const version = cache.getVersion();
  // 0.0.0 はまだ何も入れていないときの値
  return !version || version === '0.0.0' ? null : version;
}

async function readWorld(serverPath: string, world: World): Promise<WorldStatus> {
  const root = world.levelDat.getRootTag();
  const experimentsTag = root.get<CompoundTag>('experiments');

  return {
    folder: world.name,
    name: world.displayName?.trim() || null,
    experiments: experimentsTag
      ? [...experimentsTag.keys()].filter(
          (key) => !ignoredExperimentsKey.has(key) && isFlagOn(experimentsTag, key),
        )
      : [],
    education: isFlagOn(root, EDUCATION_FEATURE_KEY),
    behaviorPacks: await readPacks(serverPath, world, 'behavior'),
    resourcePacks: await readPacks(serverPath, world, 'resource'),
  };
}

async function readPacks(serverPath: string, world: World, type: AddonType): Promise<PackStatus[]> {
  const addons = await world.addons.getAddons(type);
  return world.addons.getEnabledPacks(type).map((pack) => {
    const addon =
      addons.find((addon) => addon.equals(pack)) ??
      addons.find((addon) => addon.uuid.toLowerCase() === pack.pack_id.toLowerCase());
    return {
      uuid: pack.pack_id,
      version: normalizeVersion(pack.version),
      installedVersion: addon?.normalizedVersion ?? null,
      name: addon?.name ?? null,
      path: addon ? path.relative(serverPath, addon.addonPath) : null,
    };
  });
}

function printStatus({ serverPath, version, world, allowedModules }: ServerStatus): void {
  console.log(pc.bold(pc.green('🔎  Server Status')));
  console.log();
  console.log(`Server:  ${serverPath}`);
  console.log(`Version: ${version ?? pc.dim('unknown (not installed with bds-updater)')}`);

  if (world) {
    console.log(`World:   ${world.name ?? world.folder} ${pc.dim(`(worlds/${world.folder})`)}`);
    printList('Behavior packs', world.behaviorPacks.map(formatPack));
    printList('Resource packs', world.resourcePacks.map(formatPack));
    printList('Experiments', [
      ...world.experiments.map(formatExperiment),
      ...(world.education ? ['Minecraft Education Features'] : []),
    ]);
  } else {
    console.log(`World:   ${pc.dim('none yet (start the server once to create one)')}`);
  }
  printList('Allowed script modules', allowedModules);
}

function printList(title: string, items: string[]): void {
  console.log();
  console.log(pc.bold(`${title}:`));
  for (const item of items.length ? items : [pc.dim('none')]) console.log(`  ${item}`);
}

function formatPack({ uuid, version, installedVersion, name, path }: PackStatus): string {
  if (installedVersion === null) return `${uuid} @ ${version} ${pc.yellow('(failed to locate)')}`;

  const line = `${name} @ ${version} ${pc.dim(`(${path}, ${uuid})`)}`;
  return installedVersion === version
    ? line
    : `${line} ${pc.yellow(`(installed version: ${installedVersion})`)}`;
}
