import { stripVTControlCharacters } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { FileProgressTracker, shortenPath } from '../src/file-progress';

afterEach(() => {
  vi.restoreAllMocks();
});

function capture(): { raw: () => string; lines: () => string[] } {
  const chunks: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    chunks.push(`${args.map(String).join(' ')}\n`);
  });
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    chunks.push(String(chunk));
    return true;
  });
  const raw = () => chunks.join('');
  return {
    raw,
    lines: () =>
      stripVTControlCharacters(raw())
        .split('\n')
        .filter((line) => line.trim() !== ''),
  };
}

function runItems(tracker: FileProgressTracker): void {
  tracker.addItem('a.txt', 'REPLACE');
  tracker.addItem('b.json', 'KEEP');
  tracker.addItem('c.properties', 'MERGE');
  tracker.completeItem('b.json');
  tracker.startProcessing('a.txt');
  tracker.startProcessing('c.properties');
  tracker.completeItem('a.txt');
  tracker.errorItem('c.properties', 'broken');
  tracker.finish();
}

describe('FileProgressTracker', () => {
  it('端末でなければ、終わった項目を 1 行ずつ出して描き直さない', () => {
    const setInterval = vi.spyOn(globalThis, 'setInterval');
    const output = capture();

    runItems(new FileProgressTracker(false));

    expect(output.raw()).not.toContain('\x1b[0J');
    const lines = output.lines();
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/✓\s+KEEP\s+b\.json/);
    expect(lines[1]).toMatch(/✓\s+REPLACE\s+a\.txt/);
    expect(lines[2]).toMatch(/✗\s+MERGE\s+c\.properties - broken/);
    expect(setInterval).not.toHaveBeenCalled();
  });

  it('端末では描き直し、最後に全項目の状態を出す', () => {
    const output = capture();

    runItems(new FileProgressTracker(true));

    expect(output.raw()).toContain('\x1b[0J');
    expect(output.lines().slice(-3)).toEqual([
      expect.stringMatching(/✓\s+REPLACE\s+a\.txt/),
      expect.stringMatching(/✓\s+KEEP\s+b\.json/),
      expect.stringMatching(/✗\s+MERGE\s+c\.properties - broken/),
    ]);
  });
});

describe('shortenPath', () => {
  const show = (p: string, max?: number) => {
    const { dir, file } = shortenPath(p, max);
    return dir + file;
  };

  it('トップレベルはファイル名だけ', () => {
    expect(shortenPath('server.properties')).toEqual({ dir: '', file: 'server.properties' });
  });

  it('収まるパスは省略せず、フォルダ部分とファイル名に分ける', () => {
    expect(shortenPath('config/default/permissions.json')).toEqual({
      dir: 'config/default/',
      file: 'permissions.json',
    });
  });

  it('長いネストは中間のフォルダから ... にまとめ、ファイル名は残す', () => {
    expect(show('aa/bb/cc/dd/file.json', 21)).toBe('aa/bb/cc/dd/file.json');
    expect(show('aa/bb/cc/dd/file.json', 20)).toBe('aa/.../dd/file.json');
    expect(show('aa/bb/cc/dd/file.json', 18)).toBe('aa/.../file.json');
    expect(show('aa/bb/cc/dd/file.json', 15)).toBe('.../file.json');
    expect(shortenPath('behavior_packs/vanilla_1.21.0/entities/armor_stand.json')).toEqual({
      dir: 'behavior_packs/.../',
      file: 'armor_stand.json',
    });
  });

  it('ファイル名自体が長くても切らない', () => {
    const file = 'a_very_long_file_name_that_exceeds_the_limit.json';
    expect(shortenPath(file)).toEqual({ dir: '', file });
    expect(shortenPath(`dir/sub/${file}`)).toEqual({ dir: '.../', file });
  });

  it('区切り文字は \\ も扱い、元の表記のまま出す', () => {
    expect(shortenPath('config\\default\\permissions.json')).toEqual({
      dir: 'config\\default\\',
      file: 'permissions.json',
    });
    expect(show('aa\\bb\\cc\\dd\\file.json', 20)).toBe('aa\\...\\dd\\file.json');
    expect(show('aa/bb\\cc/dd\\file.json', 20)).toBe('aa/.../dd\\file.json');
  });

  it('表示では相対パスのまま出す', () => {
    const output = capture();
    const tracker = new FileProgressTracker(false);
    tracker.addItem('config/default/permissions.json', 'REPLACE');
    tracker.completeItem('config/default/permissions.json');
    tracker.finish();

    expect(output.lines()[0]).toMatch(/✓\s+REPLACE\s+config\/default\/permissions\.json$/);
  });
});
