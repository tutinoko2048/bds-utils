import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import permissions from '../src/commands/permissions';
import { createServerDir, readJson, removeTempDirs, withoutTerminal } from './helpers';

const FILE = 'config/default/permissions.json';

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
    files: {
      [FILE]: JSON.stringify({
        allowed_modules: ['@minecraft/server', '@minecraft/server-ui'],
        other: 1,
      }),
    },
  });

describe('permissions without prompts', () => {
  it('adds and removes only the given modules', async () => {
    const cwd = createServer();

    await permissions(
      { cwd, debug: false },
      { allow: ['@minecraft/server-net'], deny: ['@minecraft/server-ui'] },
    );

    expect(readJson(cwd, FILE)).toEqual({
      allowed_modules: ['@minecraft/server', '@minecraft/server-net'],
      other: 1,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives the same result when run again', async () => {
    const cwd = createServer();
    const values = { allow: ['@minecraft/server-net'], deny: ['@minecraft/server-ui'] };

    await permissions({ cwd, debug: false }, values);
    await permissions({ cwd, debug: false }, values);

    expect(readJson(cwd, FILE)).toMatchObject({
      allowed_modules: ['@minecraft/server', '@minecraft/server-net'],
    });
  });

  it('creates the file when there is none', async () => {
    const cwd = createServerDir();

    await permissions({ cwd, debug: false }, { allow: ['@minecraft/server'] });

    expect(readJson(cwd, FILE)).toEqual({ allowed_modules: ['@minecraft/server'] });
  });

  it('warns about an unknown module but adds it', async () => {
    const cwd = createServer();

    await permissions({ cwd, debug: false }, { allow: ['@minecraft/sever-net'] });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('@minecraft/sever-net'));
    expect(readJson(cwd, FILE)).toMatchObject({
      allowed_modules: ['@minecraft/server', '@minecraft/server-ui', '@minecraft/sever-net'],
    });
  });

  it('rejects a module given to both --allow and --deny', async () => {
    const cwd = createServer();

    await expect(
      permissions(
        { cwd, debug: false },
        { allow: ['@minecraft/server-net'], deny: ['@minecraft/server-net'] },
      ),
    ).rejects.toThrow('Both --allow and --deny');
  });

  it('stops instead of prompting when there is no terminal', async () => {
    const cwd = createServer();

    await expect(withoutTerminal(() => permissions({ cwd, debug: false }, {}))).rejects.toThrow(
      'No terminal',
    );
  });
});
