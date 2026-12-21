import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { confirm, select } from '@inquirer/prompts';
import sortableCheckbox from 'inquirer-sortable-checkbox';
import addon from '../src/commands/addon';
import type { PackData, Uuid } from '../src/server';
import {
  createPack,
  createServerDir,
  readJson,
  removeTempDirs,
  withoutTerminal,
  withTerminal,
} from './helpers';

vi.mock('@inquirer/prompts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@inquirer/prompts')>()),
  select: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('inquirer-sortable-checkbox', () => ({ default: vi.fn() }));

const BP = '11111111-1111-4111-8111-111111111111';
const RP = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

const BEHAVIOR_JSON = 'worlds/main/world_behavior_packs.json';
const RESOURCE_JSON = 'worlds/main/world_resource_packs.json';
const PERMISSIONS_JSON = 'config/default/permissions.json';

const pack = (uuid: string, version: [number, number, number]): PackData => ({
  pack_id: uuid as Uuid,
  version,
});

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

/** OTHER が有効になっていて、BP と RP が development_*_packs にある鯖 */
function createServer() {
  const cwd = createServerDir({
    levelName: 'main',
    worlds: { main: { behaviorPacks: [pack(OTHER, [1, 0, 0])] }, sub: {} },
  });
  const bpDir = createPack(cwd, 'development_behavior_packs/bp', BP, [1, 0, 0]);
  const rpDir = createPack(cwd, 'development_resource_packs/rp', RP, [1, 0, 0]);
  return { cwd, bpDir, rpDir };
}

describe('addon without prompts', () => {
  it('adds a pack given by its path after the enabled packs', async () => {
    const { cwd, bpDir } = createServer();

    // パスは実行したディレクトリから見たもの
    await addon({ cwd, debug: false }, { enable: [path.relative(process.cwd(), bpDir)] });

    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0]), pack(BP, [1, 0, 0])]);
  });

  it('finds whether a pack given by its UUID is a behavior or resource pack', async () => {
    const { cwd } = createServer();

    await addon({ cwd, debug: false }, { enable: [RP, BP.toUpperCase()] });

    expect(readJson(cwd, RESOURCE_JSON)).toEqual([pack(RP, [1, 0, 0])]);
    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0]), pack(BP, [1, 0, 0])]);
  });

  it('edits the world given by --world', async () => {
    const { cwd } = createServer();

    await addon({ cwd, debug: false }, { world: 'sub', enable: [BP] });

    expect(readJson(cwd, 'worlds/sub/world_behavior_packs.json')).toEqual([pack(BP, [1, 0, 0])]);
    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0])]);
  });

  it('gives the same result when run again', async () => {
    const { cwd } = createServer();

    await addon({ cwd, debug: false }, { enable: [BP] });
    await addon({ cwd, debug: false }, { enable: [BP] });

    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0]), pack(BP, [1, 0, 0])]);
  });

  it('replaces the version of an enabled pack in place', async () => {
    const cwd = createServerDir({
      levelName: 'main',
      worlds: { main: { behaviorPacks: [pack(BP, [1, 0, 0]), pack(OTHER, [1, 0, 0])] } },
    });
    createPack(cwd, 'development_behavior_packs/bp', BP, [1, 0, 1]);

    await addon({ cwd, debug: false }, { enable: [BP] });

    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(BP, [1, 0, 1]), pack(OTHER, [1, 0, 0])]);
  });

  it('disables a pack by its UUID even if it is not found', async () => {
    const { cwd } = createServer();

    await addon({ cwd, debug: false }, { disable: [OTHER] });

    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([]);
  });

  it('disables a pack given by its path', async () => {
    const { cwd, bpDir } = createServer();
    await addon({ cwd, debug: false }, { enable: [BP] });

    await addon({ cwd, debug: false }, { disable: [bpDir] });

    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0])]);
  });

  it('asks for the path when the UUID matches packs of different versions', async () => {
    const { cwd } = createServer();
    createPack(cwd, 'worlds/main/behavior_packs/bp_old', BP, [0, 9, 0]);

    await expect(addon({ cwd, debug: false }, { enable: [BP] })).rejects.toThrow(
      'give the path of one instead',
    );
  });

  it('rejects a pack that is not found', async () => {
    const { cwd } = createServer();

    await expect(addon({ cwd, debug: false }, { enable: [OTHER] })).rejects.toThrow(
      'Pack not found',
    );
    await expect(
      addon({ cwd, debug: false }, { enable: [path.join(cwd, 'somewhere/bp')] }),
    ).rejects.toThrow('Pack not found');
  });

  it('rejects a pack given to both --enable and --disable', async () => {
    const { cwd, bpDir } = createServer();

    await expect(addon({ cwd, debug: false }, { enable: [bpDir], disable: [BP] })).rejects.toThrow(
      'Both --enable and --disable',
    );
  });

  it('stops instead of prompting when there is no terminal', async () => {
    const { cwd } = createServer();

    await expect(withoutTerminal(() => addon({ cwd, debug: false }, {}))).rejects.toThrow(
      'No terminal',
    );
  });
});

/** BP が @minecraft/server と @minecraft/server-net を使い、@minecraft/server だけが許可されている鯖 */
function createServerWithScript() {
  const cwd = createServerDir({
    levelName: 'main',
    worlds: { main: { behaviorPacks: [pack(OTHER, [1, 0, 0])] } },
    files: { [PERMISSIONS_JSON]: JSON.stringify({ allowed_modules: ['@minecraft/server'] }) },
  });
  createPack(
    cwd,
    'development_behavior_packs/bp',
    BP,
    [1, 0, 0],
    ['@minecraft/server', '@minecraft/server-net'],
  );
  return cwd;
}

describe('script modules without prompts', () => {
  it('warns about modules not in permissions.json without changing it', async () => {
    const cwd = createServerWithScript();
    const original = fs.readFileSync(path.join(cwd, PERMISSIONS_JSON), 'utf8');

    await addon({ cwd, debug: false }, { enable: [BP] });

    const output = warn.mock.calls.flat().join('\n');
    expect(output).toContain('@minecraft/server-net');
    expect(output).toContain('permissions --allow @minecraft/server-net');
    expect(output).not.toContain('--allow @minecraft/server ');
    expect(fs.readFileSync(path.join(cwd, PERMISSIONS_JSON), 'utf8')).toBe(original);
  });

  it('says nothing when the modules are allowed', async () => {
    const cwd = createServerWithScript();
    await addon({ cwd, debug: false }, { enable: [BP] });
    warn.mockClear();

    // すでに有効なパックは調べない
    await addon({ cwd, debug: false }, { enable: [BP] });
    expect(warn).not.toHaveBeenCalled();

    fs.writeFileSync(
      path.join(cwd, PERMISSIONS_JSON),
      JSON.stringify({ allowed_modules: ['@minecraft/server', '@minecraft/server-net'] }),
    );
    await addon({ cwd, debug: false }, { disable: [BP] });
    await addon({ cwd, debug: false }, { enable: [BP] });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('script modules with prompts', () => {
  beforeEach(() => {
    // 「Edit behavior packs」を選び、すべてのパックにチェックを入れる
    vi.mocked(select).mockImplementation((async ({ choices }: any) => choices[0].value) as any);
    vi.mocked(sortableCheckbox).mockImplementation((async ({ choices }: any) =>
      choices.map((choice: any) => choice.value)) as any);
  });

  it('adds the modules to permissions.json when confirmed', async () => {
    const cwd = createServerWithScript();
    vi.mocked(confirm).mockResolvedValue(true);

    await withTerminal(() => addon({ cwd, debug: false }, {}));

    expect(confirm).toHaveBeenCalledOnce();
    expect(readJson(cwd, PERMISSIONS_JSON)).toEqual({
      allowed_modules: ['@minecraft/server', '@minecraft/server-net'],
    });
    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0]), pack(BP, [1, 0, 0])]);
  });

  it('leaves permissions.json alone when declined', async () => {
    const cwd = createServerWithScript();
    const original = fs.readFileSync(path.join(cwd, PERMISSIONS_JSON), 'utf8');
    vi.mocked(confirm).mockResolvedValue(false);

    await withTerminal(() => addon({ cwd, debug: false }, {}));

    expect(fs.readFileSync(path.join(cwd, PERMISSIONS_JSON), 'utf8')).toBe(original);
    expect(readJson(cwd, BEHAVIOR_JSON)).toEqual([pack(OTHER, [1, 0, 0]), pack(BP, [1, 0, 0])]);
  });

  it('does not ask about packs that were already enabled', async () => {
    const cwd = createServerWithScript();
    await addon({ cwd, debug: false }, { enable: [BP] });

    await withTerminal(() => addon({ cwd, debug: false }, {}));

    expect(confirm).not.toHaveBeenCalled();
  });
});
