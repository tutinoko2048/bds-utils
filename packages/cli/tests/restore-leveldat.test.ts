import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import restoreLevelDat from '../src/commands/restore-leveldat';
import { createServerDir, removeTempDirs, withoutTerminal } from './helpers';

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

const levelDat = (cwd: string, world: string) => path.join(cwd, 'worlds', world, 'level.dat');

describe('restore-leveldat without prompts', () => {
  it('restores the level-name world with --yes', async () => {
    const cwd = createServerDir({ levelName: 'main', worlds: { main: {}, other: {} } });
    fs.writeFileSync(levelDat(cwd, 'main'), 'broken');
    fs.writeFileSync(levelDat(cwd, 'other'), 'broken');

    await withoutTerminal(() => restoreLevelDat({ cwd, debug: false }, { yes: true }));

    expect(fs.readFileSync(levelDat(cwd, 'main'), 'utf8')).not.toBe('broken');
    expect(fs.readFileSync(levelDat(cwd, 'other'), 'utf8')).toBe('broken');
  });

  it('restores the world given by --world', async () => {
    const cwd = createServerDir({ levelName: 'main', worlds: { main: {}, other: {} } });
    fs.writeFileSync(levelDat(cwd, 'other'), 'broken');

    await restoreLevelDat({ cwd, debug: false }, { world: 'other', yes: true });

    expect(fs.readFileSync(levelDat(cwd, 'other'), 'utf8')).not.toBe('broken');
  });

  it('stops instead of asking when there is no terminal', async () => {
    const cwd = createServerDir({ levelName: 'main', worlds: { main: {} } });
    fs.writeFileSync(levelDat(cwd, 'main'), 'broken');

    await expect(
      withoutTerminal(() => restoreLevelDat({ cwd, debug: false }, { world: 'main' })),
    ).rejects.toThrow('No terminal');
    expect(fs.readFileSync(levelDat(cwd, 'main'), 'utf8')).toBe('broken');
  });
});
