import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import status from '../src/commands/status';
import type { Uuid } from '../src/server';
import { createPack, createServerDir, removeTempDirs } from './helpers';

const BP = '11111111-1111-4111-8111-111111111111' as Uuid;
const RP = '33333333-3333-4333-8333-333333333333' as Uuid;
const MISSING = '22222222-2222-4222-8222-222222222222' as Uuid;

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

const output = () => log.mock.calls.map((args: unknown[]) => args.join(' ')).join('\n');

const createServer = () => {
  const cwd = createServerDir({
    levelName: 'main',
    worlds: {
      main: {
        experiments: { gametest: 1, voxel_shapes: 0, experiments_ever_used: 1 },
        education: 1,
        behaviorPacks: [
          { pack_id: BP, version: [1, 2, 3] },
          { pack_id: MISSING, version: [1, 0, 0] },
        ],
        resourcePacks: [{ pack_id: RP, version: [1, 0, 0] }],
      },
      other: {},
    },
    files: {
      'config/default/permissions.json': '{ "allowed_modules": ["@minecraft/server"] }',
      '.launcher-cache/cache.json': '{ "license": true, "version": "1.26.71.1" }',
    },
  });
  createPack(cwd, 'development_behavior_packs/my_pack', BP, [1, 2, 3]);
  createPack(cwd, 'development_resource_packs/my_rp', RP, [1, 0, 5]);
  return cwd;
};

it('prints only JSON with --json', async () => {
  const cwd = createServer();

  await status({ cwd, debug: false }, { json: true });

  expect(JSON.parse(output())).toEqual({
    serverPath: cwd,
    version: '1.26.71.1',
    world: {
      folder: 'main',
      name: 'main',
      experiments: ['gametest'],
      education: true,
      behaviorPacks: [
        {
          uuid: BP,
          version: '1.2.3',
          installedVersion: '1.2.3',
          name: 'my_pack',
          path: path.join('development_behavior_packs', 'my_pack'),
        },
        { uuid: MISSING, version: '1.0.0', installedVersion: null, name: null, path: null },
      ],
      resourcePacks: [
        {
          uuid: RP,
          version: '1.0.0',
          installedVersion: '1.0.5',
          name: 'my_rp',
          path: path.join('development_resource_packs', 'my_rp'),
        },
      ],
    },
    allowedModules: ['@minecraft/server'],
  });
});

it('prints the status as text', async () => {
  await status({ cwd: createServer(), debug: false }, {});

  for (const text of [
    '1.26.71.1',
    'my_pack @ 1.2.3',
    'installed version: 1.0.5',
    `${MISSING} @ 1.0.0`,
    'Beta APIs (gametest)',
  ]) {
    expect(output()).toContain(text);
  }
});

it('shows the world given by --world', async () => {
  await status({ cwd: createServer(), debug: false }, { world: 'other', json: true });

  expect(JSON.parse(output()).world).toMatchObject({ folder: 'other', experiments: [] });
});

it('rejects a world that does not exist', async () => {
  await expect(
    status({ cwd: createServer(), debug: false }, { world: 'nope', json: true }),
  ).rejects.toThrow('World not found: nope');
});

it('works on a server without a world and creates no files', async () => {
  const cwd = createServerDir();

  await status({ cwd, debug: false }, { json: true });

  expect(JSON.parse(output())).toMatchObject({ version: null, world: null, allowedModules: [] });
  expect(fs.readdirSync(cwd)).toEqual(['server.properties']);
});
