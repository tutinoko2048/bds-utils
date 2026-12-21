import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import worldSettings from '../src/commands/world-settings';
import { createServerDir, readLevelDat, removeTempDirs, withoutTerminal } from './helpers';

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

const createServer = () =>
  createServerDir({
    levelName: 'main',
    worlds: {
      main: { experiments: { gametest: 0, voxel_shapes: 1, experiments_ever_used: 1 } },
      other: { experiments: {} },
    },
  });

describe('world-settings without prompts', () => {
  it('changes only the given settings of the level-name world', async () => {
    const cwd = createServer();

    await worldSettings(
      { cwd, debug: false },
      { enable: ['gametest'], disable: ['voxel_shapes'], education: true },
    );

    expect(readLevelDat(cwd, 'main')).toEqual({
      gametest: 1,
      voxel_shapes: 0,
      experiments_ever_used: 1,
      educationFeaturesEnabled: 1,
    });
    expect(readLevelDat(cwd, 'other')).toEqual({});
    expect(warn).not.toHaveBeenCalled();
  });

  it('edits the world given by --world', async () => {
    const cwd = createServer();

    await worldSettings({ cwd, debug: false }, { world: 'other', enable: ['gametest'] });

    expect(readLevelDat(cwd, 'other')).toEqual({ gametest: 1 });
    expect(readLevelDat(cwd, 'main')).toMatchObject({ gametest: 0 });
  });

  it('gives the same result when run again', async () => {
    const cwd = createServer();
    const values = { enable: ['gametest'], education: true };

    await worldSettings({ cwd, debug: false }, values);
    await worldSettings({ cwd, debug: false }, values);

    expect(readLevelDat(cwd, 'main')).toMatchObject({ gametest: 1, educationFeaturesEnabled: 1 });
  });

  it('turns off education features with --no-education', async () => {
    const cwd = createServerDir({ levelName: 'main', worlds: { main: { education: 1 } } });

    await worldSettings({ cwd, debug: false }, { education: false });

    expect(readLevelDat(cwd, 'main')).toEqual({ educationFeaturesEnabled: 0 });
  });

  it('does not add a key to turn it off', async () => {
    const cwd = createServer();

    await worldSettings({ cwd, debug: false }, { disable: ['poi'], education: false });

    expect(readLevelDat(cwd, 'main')).not.toHaveProperty('poi');
    expect(readLevelDat(cwd, 'main')).not.toHaveProperty('educationFeaturesEnabled');
  });

  it('warns about an unknown experiment but enables it', async () => {
    const cwd = createServer();

    await worldSettings({ cwd, debug: false }, { enable: ['gametests'] });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('gametests'));
    expect(readLevelDat(cwd, 'main')).toMatchObject({ gametests: 1 });
  });

  it('rejects a key given to both --enable and --disable', async () => {
    const cwd = createServer();

    await expect(
      worldSettings({ cwd, debug: false }, { enable: ['gametest'], disable: ['gametest'] }),
    ).rejects.toThrow('Both --enable and --disable');
  });

  it('rejects a key that is not an experiment', async () => {
    const cwd = createServer();

    await expect(
      worldSettings({ cwd, debug: false }, { disable: ['experiments_ever_used'] }),
    ).rejects.toThrow('Not an experiment');
  });

  it('lists the worlds when the given one is not found', async () => {
    const cwd = createServer();

    await expect(
      worldSettings({ cwd, debug: false }, { world: 'missing', enable: ['gametest'] }),
    ).rejects.toThrow('Worlds in worlds/: main, other');
  });

  it('tells to start the server when there are no worlds yet', async () => {
    const cwd = createServerDir();

    await expect(worldSettings({ cwd, debug: false }, { enable: ['gametest'] })).rejects.toThrow(
      'start the server once',
    );
  });

  it('stops instead of prompting when there is no terminal', async () => {
    const cwd = createServer();

    await expect(
      withoutTerminal(() => worldSettings({ cwd, debug: false }, { world: 'main' })),
    ).rejects.toThrow('No terminal');
  });
});
