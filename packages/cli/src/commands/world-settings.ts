import { ByteTag, CompoundTag, TagType } from '@serenityjs/nbt';
import { checkbox, input, Separator } from '@inquirer/prompts';
import figures from '@inquirer/figures';
import pc from 'picocolors';
import type { ArgValues } from 'gunshi';
import { BedrockServer } from '../server';
import { resolveWorld, selectWorldPrompt } from '../prompts';
import type { worldSettingsArgs } from './args';
import { assertInteractive, type CommandOptions } from './shared';

export const ignoredExperimentsKey = new Set([
  'experiments_ever_used',
  'saved_with_toggled_experiments',
]);

export const EDUCATION_FEATURE_KEY = 'educationFeaturesEnabled';
const CUSTOM_KEYS_CHOICE = '__custom_keys__';

interface ExperimentEntry {
  name: string;
  isRemoved?: boolean;
}

interface Choice<T> {
  name: string;
  value: T;
  checked: boolean;
  description?: string;
}

// Last updated: 2026/11/01
const LAST_UPDATED_VERSION = '1.26.60';

const experimentList: Record<string, ExperimentEntry> = {
  // gameplay
  villager_trades_rebalance: { name: 'Villager Trade Rebalancing' },
  y_2026_drop_4: { name: 'Drop 4 2026' },

  // add-on creators
  upcoming_creator_features: { name: 'Upcoming Creator Features' },
  gametest: { name: 'Beta APIs' },
  experimental_creator_cameras: { name: 'Experimental Creator Camera Features' },
  voxel_shapes: { name: 'Voxel Shapes' },
  poi: { name: 'Points of Interest' },

  // removed
  y_2025_drop_3: { name: 'Drop 3 2025', isRemoved: true }, // removed in 1.21.131
  data_driven_biomes: { name: 'Custom biomes', isRemoved: true }, // removed in 1.21.131
  jigsaw_structures: { name: 'Data-Driven Jigsaw Structures', isRemoved: true }, // removed in 1.21.131
};

export function formatExperiment(key: string): string {
  const name = experimentList[key]?.name;
  return name ? `${name} (${key})` : key;
}

export const isFlagOn = (tag: CompoundTag, key: string) => tag.get<ByteTag>(key)?.valueOf() === 1;

type WorldSettingsValues = Partial<ArgValues<typeof worldSettingsArgs>>;

export default async function worldSettings(
  { cwd }: CommandOptions,
  // can be an empty object when opened from the interactive menu
  values: WorldSettingsValues,
): Promise<void> {
  console.log(pc.bold(pc.green('🌏  World Settings Editor')));

  const interactive = !values.enable && !values.disable && values.education === undefined;
  if (interactive) {
    assertInteractive(
      'Pass --enable, --disable or --education/--no-education to edit world settings without prompts.',
    );
  }

  const server = new BedrockServer(cwd);

  const world = interactive
    ? await selectWorldPrompt(server, values.world)
    : resolveWorld(server, values.world);

  const root = world.levelDat.getRootTag();
  const experimentsTag = root.get<CompoundTag>('experiments');
  if (!experimentsTag) throw new Error('Missing experiments tag');

  const changed = interactive
    ? await askSettings(root, experimentsTag)
    : applyChanges(root, experimentsTag, values);
  if (!changed) {
    console.log();
    console.log(pc.dim('No changes'));
    return;
  }

  world.levelDat.save();

  console.log();
  console.log(pc.green('Successfully updated experiments!'));
}

/**
 * 指定された項目だけを切り替える
 * @returns 何か変えたか
 */
function applyChanges(
  root: CompoundTag,
  experimentsTag: CompoundTag,
  { enable = [], disable = [], education }: WorldSettingsValues,
): boolean {
  const both = enable.filter((key) => disable.includes(key));
  if (both.length) throw new Error(`Both --enable and --disable are given for: ${both.join(', ')}`);

  const notExperiments = [...enable, ...disable].filter((key) => ignoredExperimentsKey.has(key));
  if (notExperiments.length) throw new Error(`Not an experiment: ${notExperiments.join(', ')}`);

  const changes: string[] = [];

  if (education !== undefined && isFlagOn(root, EDUCATION_FEATURE_KEY) !== education) {
    root.set(EDUCATION_FEATURE_KEY, new ByteTag(education ? 1 : 0));
    changes.push(
      education
        ? pc.greenBright('+ Minecraft Education Features')
        : pc.redBright('- Minecraft Education Features'),
    );
  }

  for (const key of new Set(enable)) {
    const entry = experimentList[key];
    if (!entry && !experimentsTag.has(key)) {
      console.warn(pc.yellow(`${figures.warning}  Unknown experiment: ${key} (enabled anyway)`));
    } else if (entry?.isRemoved) {
      console.warn(
        pc.yellow(
          `${figures.warning}  ${formatExperiment(key)} is no longer in the game as of ${LAST_UPDATED_VERSION} (enabled anyway)`,
        ),
      );
    }

    if (isFlagOn(experimentsTag, key)) continue;
    experimentsTag.set(key, new ByteTag(1));
    changes.push(pc.greenBright(`+ ${formatExperiment(key)}`));
  }

  for (const key of new Set(disable)) {
    // 対話と同じく、level.dat にない項目は足さない
    if (!isFlagOn(experimentsTag, key)) continue;
    experimentsTag.set(key, new ByteTag(0));
    changes.push(pc.redBright(`- ${formatExperiment(key)}`));
  }

  if (changes.length) {
    console.log();
    for (const change of changes) console.log(change);
  }
  return changes.length > 0;
}

/**
 * チェックボックスで選ばせ、選ばれたとおりに切り替える
 * @returns 何か変えたか
 */
async function askSettings(root: CompoundTag, experimentsTag: CompoundTag): Promise<boolean> {
  const experimentStates: Map<string, ExperimentEntry & { defaultValue: boolean }> = new Map();
  // get existing values
  for (const [key, tag] of experimentsTag.entries()) {
    if (ignoredExperimentsKey.has(key)) continue;
    if (tag.type === TagType.Byte) {
      const listEntry = experimentList[key];
      experimentStates.set(key, {
        name: listEntry ? listEntry.name : key,
        defaultValue: tag.valueOf() === 1, // use current value
        isRemoved: listEntry ? listEntry.isRemoved : true, // treat as removed if not in list
      });
    }
  }
  // get defined values
  for (const [key, exp] of Object.entries(experimentList)) {
    if (experimentStates.has(key)) continue;
    if (exp.isRemoved) continue; // skip removed experiments

    experimentStates.set(key, {
      name: exp.name,
      defaultValue: false, // treat as "false" if not exist in tag
    });
  }

  const experimentChoices: Choice<string>[] = [...experimentStates.entries()]
    .toSorted(([, x]) => (x.isRemoved ? 1 : -1))
    .map(([key, exp]) => ({
      name: exp.name + (exp.isRemoved ? pc.dim(' (removed)') : ''),
      value: key,
      checked: exp.defaultValue,
      description: exp.isRemoved
        ? `${pc.yellow(figures.warning)}  ${pc.dim(pc.italic(`This experiment has been removed in the current version: ${LAST_UPDATED_VERSION}`))}`
        : undefined,
    }));

  const checkedKeys = await checkbox({
    message: 'Check experiments to enable:',
    choices: [
      new Separator(pc.whiteBright('--- Common ---')),
      {
        name: 'Minecraft Education Features',
        value: EDUCATION_FEATURE_KEY,
        checked: root.get<ByteTag>(EDUCATION_FEATURE_KEY)?.valueOf() === 1,
      },
      new Separator(pc.whiteBright('--- Experiments ---')),
      ...experimentChoices,
      new Separator(pc.whiteBright('--- Other ---')),
      {
        name: 'Add custom experiment keys...',
        value: CUSTOM_KEYS_CHOICE,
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
    pageSize: experimentStates.size + 5,
  });

  // custom keys for experiments not in the list yet
  const customKeys = checkedKeys.includes(CUSTOM_KEYS_CHOICE)
    ? (await input({ message: 'Experiment keys to enable (comma-separated):' }))
        .split(',')
        .map((key) => key.trim())
        .filter((key) => key && !ignoredExperimentsKey.has(key))
    : [];

  let changed = false;
  // 値が変わるときだけ書く。level.dat にない項目はオフとみなし、オフのままなら足さない
  const setFlag = (tag: CompoundTag, key: string, enabled: boolean) => {
    const current = tag.get<ByteTag>(key)?.valueOf();
    if (current === undefined ? !enabled : (current === 1) === enabled) return;
    tag.set(key, new ByteTag(enabled ? 1 : 0));
    changed = true;
  };

  // common settings
  setFlag(root, EDUCATION_FEATURE_KEY, checkedKeys.includes(EDUCATION_FEATURE_KEY));

  // experiment settings
  for (const key of experimentStates.keys()) {
    setFlag(experimentsTag, key, checkedKeys.includes(key));
  }
  for (const key of customKeys) {
    setFlag(experimentsTag, key, true);
  }

  return changed;
}
