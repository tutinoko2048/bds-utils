import * as path from 'node:path';
import pc from 'picocolors';
import { select } from '@inquirer/prompts';
import figures from '@inquirer/figures';
import sortableCheckbox from 'inquirer-sortable-checkbox';
import type { ArgValues } from 'gunshi';
import { Addon, AddonType, BedrockServer, PackData, Uuid, World } from '../server';
import { resolveWorld, selectWorldPrompt } from '../prompts';
import { normalizeVersion } from '../util';
import type { addonArgs } from './args';
import { assertInteractive, type CommandOptions } from './shared';

// picocolors has no 256-color helper; follow its color detection (NO_COLOR, --no-color, ...)
const orange = (str: string) => (pc.isColorSupported ? `\x1b[38;5;214m${str}\x1b[39m` : str);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ADDON_TYPES: AddonType[] = ['behavior', 'resource'];

const PACK_LOCATIONS =
  'Packs are looked for in development_behavior_packs and development_resource_packs, and in behavior_packs and resource_packs of the world.';

type AddonValues = Partial<ArgValues<typeof addonArgs>>;

export default async function addon(
  { cwd }: CommandOptions,
  // can be an empty object when opened from the interactive menu
  values: AddonValues,
): Promise<void> {
  console.log(pc.bold(orange('📦  Addon Manager')));

  if (values.enable || values.disable) {
    const world = resolveWorld(new BedrockServer(cwd), values.world);
    await applyChanges(cwd, world, values);
    return;
  }

  assertInteractive('Pass --enable or --disable to edit packs without prompts.');

  const action = await select({
    message: 'Select an action:',
    choices: [
      {
        name: 'Edit behavior packs',
        value: () => editAddon(cwd, 'behavior', values.world),
      },
      {
        name: 'Edit resource packs',
        value: () => editAddon(cwd, 'resource', values.world),
      },
    ],
  });

  await action();
}

/**
 * 指定されたパックだけを有効・無効にする。ほかのパックとその並びはそのまま
 */
async function applyChanges(
  serverPath: string,
  world: World,
  { enable = [], disable = [] }: AddonValues,
): Promise<void> {
  const addons = (
    await Promise.all(ADDON_TYPES.map((type) => world.addons.getAddons(type)))
  ).flat();

  const toEnable = [...new Set(enable.map((spec) => findPack(addons, spec)))];
  // 見つからないパックも無効にできるよう、UUID は場所を探さずにそのまま使う
  const toDisable = new Set(
    disable.map((spec) =>
      (UUID_PATTERN.test(spec) ? spec : findPack(addons, spec).uuid).toLowerCase(),
    ),
  );

  const both = toEnable.filter((addon) => toDisable.has(addon.uuid.toLowerCase()));
  if (both.length) {
    throw new Error(
      `Both --enable and --disable are given for: ${both.map((addon) => addon.name).join(', ')}`,
    );
  }

  const changes: string[] = [];

  for (const type of ADDON_TYPES) {
    const current = world.addons.getEnabledPacks(type);
    const packs: PackData[] = [];
    let changed = false;

    for (const pack of current) {
      if (toDisable.has(pack.pack_id.toLowerCase())) {
        const addon = addons.find((addon) => addon.equals(pack));
        changes.push(pc.redBright(`- ${formatName(addon ?? pack, serverPath)}`));
        changed = true;
      } else {
        packs.push(pack);
      }
    }

    for (const addon of toEnable.filter((addon) => addon.type === type)) {
      const pack: PackData = { pack_id: addon.uuid, version: addon.version };
      const index = packs.findIndex((p) => p.pack_id.toLowerCase() === addon.uuid.toLowerCase());
      const enabled = packs[index];

      if (!enabled) {
        packs.push(pack);
        changes.push(pc.greenBright(`+ ${formatName(addon, serverPath)}`));
      } else if (normalizeVersion(enabled.version) !== addon.normalizedVersion) {
        // バージョンを上げたパックを入れ直したときは、同じ位置で差し替える
        packs[index] = pack;
        changes.push(
          pc.yellowBright(
            `~ ${formatName(addon, serverPath)} ${pc.dim(`(was ${normalizeVersion(enabled.version)})`)}`,
          ),
        );
      } else {
        continue;
      }
      changed = true;
    }

    if (!changed) continue;
    world.addons.setEnabledPacks(type, packs);
    world.addons.saveEnabledPacks(type);
  }

  console.log();
  if (!changes.length) {
    console.log(pc.dim('No changes'));
    return;
  }
  for (const change of changes) console.log(change);

  console.log(`\n${pc.green('Successfully saved enabled packs!')}`);
}

/**
 * パスか UUID でパックを探す。パスは実行したディレクトリから見たもの
 */
function findPack(addons: Addon[], spec: string): Addon {
  if (UUID_PATTERN.test(spec)) {
    const found = addons.filter((addon) => addon.uuid.toLowerCase() === spec.toLowerCase());
    if (!found.length) throw new Error(`Pack not found: ${spec}. ${PACK_LOCATIONS}`);

    // development と world の両方に同じものがあるだけなら、どちらでもよい
    const kinds = new Set(found.map((addon) => `${addon.type}@${addon.normalizedVersion}`));
    if (kinds.size > 1) {
      throw new Error(
        [
          `More than one pack has the UUID ${spec}: give the path of one instead.`,
          ...found.map((addon) => `- ${addon.normalizedVersion}: ${addon.addonPath}`),
        ].join('\n'),
      );
    }
    return found[0]!;
  }

  const packPath = path.resolve(spec);
  const found = addons.find((addon) => path.relative(addon.addonPath, packPath) === '');
  if (!found) throw new Error(`Pack not found: ${packPath}. ${PACK_LOCATIONS}`);
  return found;
}

async function editAddon(serverPath: string, type: AddonType, worldName?: string) {
  const server = new BedrockServer(serverPath);
  const world = await selectWorldPrompt(server, worldName);
  const addons = await world.addons.getAddons(type);
  const enabledPacks = world.addons.getEnabledPacks(type);

  const choices = new Map<
    `${Uuid}@${string}`,
    { name: string; value: { addon?: Addon; pack: PackData }; checked: boolean }
  >();

  for (const pack of enabledPacks) {
    const addon = addons.find((addon) => addon.equals(pack));
    choices.set(`${pack.pack_id}@${normalizeVersion(pack.version)}`, {
      name: formatName(addon ?? pack, serverPath),
      value: { addon, pack },
      checked: true,
    });
  }

  for (const addon of addons) {
    const key = `${addon.uuid}@${addon.normalizedVersion}` as const;
    if (choices.has(key)) continue;
    choices.set(key, {
      name: formatName(addon, serverPath),
      value: {
        addon,
        pack: { pack_id: addon.uuid, version: addon.version },
      },
      checked: false,
    });
  }

  if (choices.size === 0) throw new Error(pc.red('No addons available.'));

  const result = await sortableCheckbox({
    message: `Check ${type} packs to enable:`,
    choices: Array.from(choices.values()),
    theme: {
      helpMode: 'always',
      icon: {
        checked: ` ${pc.green(figures.tick)} `,
        unchecked: ` ${pc.red(figures.cross)} `,
      },
    },
    pageSize: choices.size,
  });

  world.addons.setEnabledPacks(
    type,
    result.map((r) => r.pack),
  );
  world.addons.saveEnabledPacks(type);

  console.log('\n=== Pack Stack ===');
  console.log(
    result
      .map((value, i) => `${i + 1}. ${formatName(value.addon ?? value.pack, serverPath)}`)
      .join('\n'),
  );

  console.log(`\n${pc.green('Successfully saved enabled packs!')}`);
}

function formatName(addon: Addon | PackData, serverPath: string): string {
  return addon instanceof Addon
    ? `${addon.name} @ ${addon.normalizedVersion} ${pc.dim(`(${path.relative(serverPath, addon.addonPath)})`)}`
    : `${addon.pack_id} @ ${normalizeVersion(addon.version)} ${pc.dim('(failed to locate)')}`;
}
