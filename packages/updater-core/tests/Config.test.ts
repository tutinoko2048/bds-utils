import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { loadConfig } from '../src/Config';
import { createServerDir, removeTempDirs } from './helpers';

afterEach(async () => {
  await removeTempDirs();
});

const load = async (content: string) =>
  loadConfig(await createServerDir({ files: { 'bds-updater.json': content } }));

describe('loadConfig', () => {
  it('returns the default when there is no file', async () => {
    expect(loadConfig(await createServerDir())).toEqual({ keep: [] });
  });

  it('normalizes the paths and allows comments and trailing commas', async () => {
    const config = await load('{\n  // keep\n  "keep": ["plugins/", " a/b ",],\n}');

    expect(config.keep).toEqual(['plugins', path.normalize('a/b')]);
  });

  it.each(['../outside', '/absolute', '.', ''])('rejects the path %j', async (item) => {
    await expect(load(JSON.stringify({ keep: [item] }))).rejects.toThrow('Invalid path');
  });

  it('rejects a broken file', async () => {
    await expect(load('{ "keep": [')).rejects.toThrow('Failed to parse');
  });

  it('rejects keep that is not an array of strings', async () => {
    await expect(load('{ "keep": "plugins" }')).rejects.toThrow('must be an array');
  });
});
