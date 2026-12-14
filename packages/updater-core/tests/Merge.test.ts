import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
  packetLimitConfigMerger,
  permissionsJsonMerger,
  serverPropertiesMerger,
} from '../src/Merge';
import { createServerDir, removeTempDirs, writeFiles } from './helpers';

afterEach(async () => {
  await removeTempDirs();
});

/** 新しいバージョンのファイルを newDir に、今のファイルを oldDir に置いて merger を呼ぶ */
async function merge(
  merger: typeof serverPropertiesMerger,
  file: string,
  newContent: string,
  oldContent?: string,
): Promise<string> {
  const newDir = await createServerDir({ files: { [file]: newContent } });
  const oldDir = await createServerDir();
  if (oldContent !== undefined) await writeFiles(oldDir, { [file]: oldContent });
  return merger.onFile!(`${newDir}/${file}`, oldDir);
}

describe('serverPropertiesMerger', () => {
  const mergeProperties = (newContent: string, oldContent?: string) =>
    merge(serverPropertiesMerger, 'server.properties', newContent, oldContent);

  it('uses the new file when there is no old one', async () => {
    expect(await mergeProperties('a=1\n')).toBe('a=1\n');
  });

  it('fails instead of using the new file when the old one cannot be read', async () => {
    const newDir = await createServerDir({ files: { 'server.properties': 'a=1\n' } });
    // フォルダにして、あるのに読めない状態にする
    const oldDir = await createServerDir({ files: { 'server.properties/blocker': '' } });

    await expect(
      serverPropertiesMerger.onFile!(`${newDir}/server.properties`, oldDir),
    ).rejects.toThrow();
  });

  it('keeps the user values and adds new keys', async () => {
    const result = await mergeProperties('a=1\nb=2\n', '# comment\na=changed\n');

    expect(result).toContain('# comment');
    expect(result).toContain('a=changed');
    expect(result).not.toContain('a=1');
    expect(result).toContain('b=2');
  });

  it('handles CRLF line endings', async () => {
    const result = await mergeProperties('a=1\r\nb=2\r\n', 'a=changed\r\n');

    expect(result).not.toContain('a=1');
    expect(result).toContain('b=2');
  });

  it('does not add a key that the user left empty', async () => {
    const result = await mergeProperties('server-name=Dedicated Server\n', 'server-name=\n');

    expect(result).not.toContain('server-name=Dedicated Server');
  });
});

describe('permissionsJsonMerger', () => {
  const file = 'config/default/permissions.json';
  const mergePermissions = (newModules: string[], oldContent?: string) =>
    merge(permissionsJsonMerger, file, JSON.stringify({ allowed_modules: newModules }), oldContent);

  it('uses the new file when there is no old one', async () => {
    const result = await mergePermissions(['a']);

    expect(JSON.parse(result)).toEqual({ allowed_modules: ['a'] });
  });

  it('merges the modules without duplicates', async () => {
    const result = await mergePermissions(['a', 'b'], '{ "allowed_modules": ["b", "c"] }');

    expect(JSON.parse(result).allowed_modules.toSorted()).toEqual(['a', 'b', 'c']);
  });

  it('reads an old file with comments', async () => {
    const result = await mergePermissions(
      ['a'],
      '{\n  // added by me\n  "allowed_modules": ["c"]\n}',
    );

    expect(JSON.parse(result).allowed_modules.toSorted()).toEqual(['a', 'c']);
  });

  it('explains how to fix an old file that is not valid JSON', async () => {
    await expect(mergePermissions(['a'], '{ "allowed_modules": [')).rejects.toThrow(
      /^Failed to parse config\/default\/permissions\.json: \w+ at offset \d+\. Fix the file, or delete it/,
    );
  });

  it.each(['{}', 'null', '[]', '{ "allowed_modules": "a" }', '{ "allowed_modules": [1] }'])(
    'explains how to fix an old file without a list of modules: %s',
    async (oldContent) => {
      await expect(mergePermissions(['a'], oldContent)).rejects.toThrow(
        '"allowed_modules" in config/default/permissions.json must be an array of module names. Fix the file, or delete it to use the one from the new version.',
      );
    },
  );
});

describe('packetLimitConfigMerger', () => {
  const file = 'packetlimitconfig.json';
  const group = (ids: number[], drainRatePerSec: number) => ({
    minecraftPacketIds: ids,
    algorithm: {
      name: 'BucketPacketLimitAlgorithm',
      params: { drainRatePerSec, maxBucketSize: 5 },
    },
  });
  const config = (...groups: object[]) => JSON.stringify({ limitGroups: groups }, null, 2);
  const mergeConfig = (newContent: string, oldContent?: string) =>
    merge(packetLimitConfigMerger, file, newContent, oldContent);
  const groupsOf = (result: string) =>
    (JSON.parse(result).limitGroups as ReturnType<typeof group>[]).map((g) => [
      g.minecraftPacketIds,
      g.algorithm.params.drainRatePerSec,
    ]);

  it('uses the new file when there is no old one', async () => {
    const newContent = config(group([1], 10));

    expect(await mergeConfig(newContent)).toBe(newContent);
  });

  it('returns the old file as it is when nothing is new', async () => {
    const oldContent =
      '{\n  // tuned by me\n  "limitGroups": [ { "minecraftPacketIds": [ 1, 2 ] } ],\n}';

    expect(await mergeConfig(config(group([1], 10), group([2], 20)), oldContent)).toBe(oldContent);
  });

  it('keeps the user values and adds the groups of new packets', async () => {
    const result = await mergeConfig(
      config(group([1, 2], 10), group([3], 30)),
      config(group([1, 2], 99)),
    );

    expect(groupsOf(result)).toEqual([
      [[1, 2], 99],
      [[3], 30],
    ]);
  });

  it('adds only the packets that the user file does not have', async () => {
    // 利用者は 1 と 2 を別のグループに分けている。新しいバージョンでは 2 と 3 が同じグループ
    const result = await mergeConfig(
      config(group([1], 10), group([2, 3], 20)),
      config(group([1], 11), group([2], 22)),
    );

    expect(groupsOf(result)).toEqual([
      [[1], 11],
      [[2], 22],
      [[3], 20],
    ]);
  });

  it('keeps the comments and other keys of the user file, and adds new top-level keys', async () => {
    const oldContent = '{\n  // tuned by me\n  "mine": true,\n  "limitGroups": []\n}';
    const newContent = JSON.stringify({ limitGroups: [group([1], 10)], added: { a: 1 } });

    const result = await mergeConfig(newContent, oldContent);

    expect(result).toContain('// tuned by me');
    const { parse } = await import('jsonc-parser');
    expect(parse(result)).toEqual({ mine: true, limitGroups: [group([1], 10)], added: { a: 1 } });
  });

  it('leaves the user file alone when the new file is not what is expected', async () => {
    const oldContent = config(group([1], 99));

    expect(await mergeConfig('[]', oldContent)).toBe(oldContent);
    expect(await mergeConfig('{ "limitGroups": "none" }', oldContent)).toBe(oldContent);
  });

  it('explains how to fix an old file that is not valid JSON', async () => {
    await expect(mergeConfig(config(), '{ "limitGroups": [')).rejects.toThrow(
      /^Failed to parse packetlimitconfig\.json: \w+ at offset \d+\. Fix the file, or delete it/,
    );
  });

  it.each(['{}', 'null', '[]', '{ "limitGroups": {} }', '{ "limitGroups": [{}] }'])(
    'explains how to fix an old file without a list of groups: %s',
    async (oldContent) => {
      await expect(mergeConfig(config(), oldContent)).rejects.toThrow(
        '"limitGroups" in packetlimitconfig.json must be an array of groups with "minecraftPacketIds". Fix the file, or delete it to use the one from the new version.',
      );
    },
  );
});
