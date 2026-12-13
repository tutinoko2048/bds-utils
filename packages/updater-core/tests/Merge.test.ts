import { afterEach, describe, expect, it } from 'vite-plus/test';
import { permissionsJsonMerger, serverPropertiesMerger } from '../src/Merge';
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
