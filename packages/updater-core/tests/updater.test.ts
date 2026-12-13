import { createHash } from 'node:crypto';
import * as net from 'node:net';
import { rm } from 'node:fs/promises';
import * as path from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import {
  createServerDir,
  createZip,
  exists,
  readCache,
  readText,
  removeTempDirs,
  runQuietly,
  serverFiles,
  startFakeServer,
  writeFiles,
  type FakeServer,
} from './helpers';
import { DOWNLOAD_BASE_URL_ENV, VERSIONS_URL_ENV } from '../src/sources';

// 1.1.5 は一覧にあるが zip がない (404)、1.1.9 は zip が壊れている
const STABLE = '1.2.0';
const PREVIEW = '1.3.0.20';

let server: FakeServer;

beforeAll(async () => {
  // 途中で切れた zip と、切れる前の zip のマニフェスト
  const fullZip = await createZip(serverFiles('1.1.3', { 'padding.txt': 'x'.repeat(4000) }));
  const truncatedZip = fullZip.subarray(0, Math.floor(fullZip.length * 0.6));
  const fullManifest = {
    sha1: createHash('sha1').update(fullZip).digest('hex'),
    size_in_bytes: fullZip.length,
  };

  server = await startFakeServer({
    versions: {
      stable: STABLE,
      preview: PREVIEW,
      versions: [
        '1.0.0',
        '1.1.0',
        '1.1.1',
        '1.1.2',
        '1.1.3',
        '1.1.4',
        '1.1.5',
        '1.1.6',
        '1.1.7',
        '1.1.8',
        '1.1.9',
        '1.1.10',
        STABLE,
      ],
      preview_versions: [PREVIEW],
    },
    builds: {
      '1.0.0': serverFiles('1.0.0'),
      '1.1.0': serverFiles('1.1.0'),
      '1.1.1': serverFiles('1.1.1'),
      '1.1.2': truncatedZip,
      '1.1.3': truncatedZip,
      '1.1.4': serverFiles('1.1.4'),
      '1.1.6': serverFiles('1.1.6'),
      '1.1.10': serverFiles('1.1.10'),
      // 配布物にワールドや利用者の設定と同じ名前のものが入っている
      '1.1.7': serverFiles('1.1.7', {
        'worlds/Bedrock level/level.dat': 'world from the package',
        'worlds/Bedrock level/db/CURRENT': 'db from the package',
      }),
      // 展開先の外を指そうとするエントリが入っている
      '1.1.8': await createZip({
        ...serverFiles('1.1.8'),
        '../../worlds/Bedrock level/level.dat': 'escaped',
        '../../escaped.txt': 'escaped',
      }),
      '1.1.9': Buffer.from('this is not a zip file'),
      [STABLE]: serverFiles(STABLE, {
        // 新しいバージョンで増えた設定
        'server.properties': 'server-name=Dedicated Server\ngamemode=survival\nnew-option=true\n',
        'config/default/permissions.json': JSON.stringify({
          allowed_modules: ['@minecraft/server', '@minecraft/server-ui'],
        }),
      }),
      [PREVIEW]: serverFiles(PREVIEW),
    },
    manifests: {
      // zip と合わない SHA-1
      '1.1.1': { sha1: '0'.repeat(40), size_in_bytes: undefined },
      // 途中で切れた zip に、切れる前の値
      '1.1.2': fullManifest,
      '1.1.3': fullManifest,
      // マニフェストがない
      '1.1.4': null,
      // SHA-1 が載っていない古いバージョンの形。サイズは合わせる
      '1.1.6': { size_in_bytes: (await createZip(serverFiles('1.1.6'))).length },
      // 照合に使える値がない
      '1.1.10': { sha1: 'not a hash', size_in_bytes: '10' },
    },
    withoutContentLength: ['1.1.3'],
  });
});

afterAll(async () => {
  await server.close();
});

beforeEach(() => {
  server.requests.length = 0;
  server.setVersionsStatus(200);
  server.stubEnv();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await removeTempDirs();
});

/** 何も待ち受けていない URL。つなぐと ECONNREFUSED になる */
async function closedUrl(): Promise<string> {
  const closed = net.createServer();
  await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const { port } = closed.address() as net.AddressInfo;
  await new Promise((resolve) => closed.close(resolve));
  return `http://127.0.0.1:${port}`;
}

function downloads(): string[] {
  return server.requests.filter((url) => url.endsWith('.zip'));
}

/** 1.1.0 が入っていて、利用者が設定を書き換えた鯖フォルダ */
async function createInstalledServer(version = '1.1.0'): Promise<string> {
  return createServerDir({
    version,
    files: serverFiles(version, {
      'server.properties': 'server-name=My Server\ngamemode=creative\n',
      'allowlist.json': '[{"name":"Steve"}]',
      'permissions.json': '[{"permission":"operator","xuid":"1"}]',
      'config/default/permissions.json': JSON.stringify({
        allowed_modules: ['@minecraft/server', '@minecraft/server-net'],
      }),
      'worlds/Bedrock level/level.dat': 'my world',
    }),
  });
}

describe('install with a target', () => {
  it('installs the stable version into an empty folder', async () => {
    const dir = await createServerDir();

    const { code, output } = await runQuietly({ cwd: dir, target: 'stable', yes: true });

    expect(code, output).toBe(0);
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
    expect(await readCache(dir)).toEqual({ license: true, version: STABLE });
    // 展開に使ったキャッシュは消える
    expect(await exists(dir, '.launcher-cache/_bedrock_server')).toBe(false);
  });

  it('updates while keeping and merging the user files', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: 'latest', yes: true });

    expect(code, output).toBe(0);
    expect(await readCache(dir)).toMatchObject({ version: STABLE });

    // 置き換わる
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
    expect(await readText(dir, 'behavior_packs/vanilla/manifest.json')).toContain(STABLE);
    // そのまま残る
    expect(await readText(dir, 'allowlist.json')).toBe('[{"name":"Steve"}]');
    expect(await readText(dir, 'permissions.json')).toBe('[{"permission":"operator","xuid":"1"}]');
    expect(await readText(dir, 'worlds/Bedrock level/level.dat')).toBe('my world');
    // 利用者の値を残したまま、新しいキーが足される
    const properties = await readText(dir, 'server.properties');
    expect(properties).toContain('server-name=My Server');
    expect(properties).toContain('gamemode=creative');
    expect(properties).toContain('new-option=true');
    // モジュールは両方の和になる
    const permissions = JSON.parse((await readText(dir, 'config/default/permissions.json'))!);
    expect(permissions.allowed_modules.toSorted()).toEqual([
      '@minecraft/server',
      '@minecraft/server-net',
      '@minecraft/server-ui',
    ]);
  });

  it('downloads a preview version from the preview path', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: 'preview', yes: true });

    expect(code, output).toBe(0);
    expect(downloads()).toEqual([
      expect.stringMatching(new RegExp(`-preview/bedrock-server-${PREVIEW}\\.zip$`)),
    ]);
    expect(await readCache(dir)).toMatchObject({ version: PREVIEW });
  });

  it('does nothing when the version is already installed', async () => {
    const dir = await createInstalledServer(STABLE);
    await writeFiles(dir, { 'bedrock_server.exe': 'untouched' });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(output).toContain('already installed');
    expect(downloads()).toEqual([]);
    expect(await readText(dir, 'bedrock_server.exe')).toBe('untouched');
  });

  it('reinstalls the same version with --force', async () => {
    const dir = await createInstalledServer(STABLE);
    await writeFiles(dir, { 'bedrock_server.exe': 'broken' });

    const { code, output } = await runQuietly({
      cwd: dir,
      target: STABLE,
      yes: true,
      force: true,
    });

    expect(code, output).toBe(0);
    expect(downloads()).toHaveLength(1);
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
  });

  it('uses the extracted cache instead of downloading', async () => {
    const dir = await createInstalledServer();
    await writeFiles(dir, {
      '.launcher-cache/_bedrock_server/.VERSION': STABLE,
      '.launcher-cache/_bedrock_server/bedrock_server.exe': 'from cache',
      '.launcher-cache/_bedrock_server/bedrock_server': 'from cache',
    });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(downloads()).toEqual([]);
    expect(await readText(dir, 'bedrock_server.exe')).toBe('from cache');
  });

  it('does not mix in the cache of another version', async () => {
    const dir = await createInstalledServer();
    await writeFiles(dir, {
      '.launcher-cache/_bedrock_server/.VERSION': '1.1.0',
      '.launcher-cache/_bedrock_server/only-in-1.1.0.txt': 'stale',
    });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(downloads()).toHaveLength(1);
    expect(await exists(dir, 'only-in-1.1.0.txt')).toBe(false);
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
  });

  it('downloads again on retry when updating the files fails', async () => {
    const dir = await createInstalledServer();
    // server.properties をフォルダにして、マージ結果の書き込みを失敗させる
    await rm(path.join(dir, 'server.properties'));
    await writeFiles(dir, { 'server.properties/blocker': '' });

    const first = await runQuietly({ cwd: dir, target: STABLE, yes: true });
    expect(first.code, first.output).toBe(1);
    // 配置で中身が移されて欠けたキャッシュは、使えるものとして残さない
    expect(await exists(dir, '.launcher-cache/_bedrock_server/.VERSION')).toBe(false);

    await rm(path.join(dir, 'server.properties'), { recursive: true });
    const second = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(second.code, second.output).toBe(0);
    expect(downloads()).toHaveLength(2);
    expect(await exists(dir, '.launcher-cache/_bedrock_server')).toBe(false);
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
    expect(await readText(dir, 'behavior_packs/vanilla/manifest.json')).toBe(
      `{"version":"${STABLE}"}`,
    );
    expect(await readText(dir, 'server.properties')).toContain('new-option=true');
  });

  it('waits for every copy and stops the progress display when a merge in a folder fails', async () => {
    const dir = await createInstalledServer();
    // allowed_modules がなくマージできない。保持対象を含む config/ の中で失敗させる
    await writeFiles(dir, { 'config/default/permissions.json': '{}' });
    // タイマーは端末のときだけ動くので、端末として動かす
    const isTTY = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    const setInterval = vi.spyOn(globalThis, 'setInterval');
    const clearInterval = vi.spyOn(globalThis, 'clearInterval');

    try {
      const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

      expect(code, output).toBe(1);
      expect(output).toContain('Failed to merge permissions.json');
      // 失敗を返した時点で、ほかの移動は終わっている
      expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
      expect(await readText(dir, 'release-notes.txt')).toBe(`release notes ${STABLE}`);
      // 進捗表示のタイマーが止まっている
      const timers = setInterval.mock.results.map((result) => result.value);
      expect(timers.length).toBeGreaterThan(0);
      const cleared = clearInterval.mock.calls.map(([timer]) => timer);
      for (const timer of timers) expect(cleared).toContain(timer);
    } finally {
      setInterval.mockRestore();
      clearInterval.mockRestore();
      if (isTTY) Object.defineProperty(process.stdout, 'isTTY', isTTY);
      else delete (process.stdout as { isTTY?: boolean }).isTTY;
    }
  });

  it('keeps the files and folders listed in bds-updater.json', async () => {
    const dir = await createInstalledServer();
    await writeFiles(dir, {
      'bds-updater.json': '{ "keep": ["behavior_packs/vanilla", "release-notes.txt",] }',
      'behavior_packs/vanilla/manifest.json': 'customized',
      'release-notes.txt': 'my notes',
    });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(await readText(dir, 'behavior_packs/vanilla/manifest.json')).toBe('customized');
    expect(await readText(dir, 'release-notes.txt')).toBe('my notes');
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${STABLE}`);
  });
});

describe('user data is never lost', () => {
  const WORLD = 'worlds/Bedrock level/level.dat';

  it('never replaces the worlds, even when the package has a worlds folder', async () => {
    const dir = await createInstalledServer('1.0.0');
    await writeFiles(dir, { 'worlds/Bedrock level/db/000001.ldb': 'my chunks' });

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.7', yes: true });

    expect(code, output).toBe(0);
    expect(await readText(dir, WORLD)).toBe('my world');
    expect(await readText(dir, 'worlds/Bedrock level/db/000001.ldb')).toBe('my chunks');
    expect(await exists(dir, 'worlds/Bedrock level/db/CURRENT')).toBe(false);
  });

  it('does not let entries with ".." in the package reach the worlds', async () => {
    const dir = await createInstalledServer('1.0.0');

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.8', yes: true });

    // unzip-stream が ".." を "." に直すので、展開先の中に収まる。worlds に来たものは置き換えない
    expect(code, output).toBe(0);
    expect(await readText(dir, WORLD)).toBe('my world');
    expect(await exists(path.dirname(dir), 'escaped.txt')).toBe(false);
  });

  it('keeps the user files when every other file fails to be placed', async () => {
    const dir = await createInstalledServer();
    // マージできない内容にして失敗させる。ほかのファイルの配置は進む
    await writeFiles(dir, { 'config/default/permissions.json': 'not json' });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(1);
    expect(await readText(dir, WORLD)).toBe('my world');
    expect(await readText(dir, 'server.properties')).toContain('server-name=My Server');
    expect(await readText(dir, 'allowlist.json')).toBe('[{"name":"Steve"}]');
    expect(await readText(dir, 'permissions.json')).toBe('[{"permission":"operator","xuid":"1"}]');
    expect(await readText(dir, 'config/default/permissions.json')).toBe('not json');
  });

  it('does not merge a file listed in "keep"', async () => {
    const dir = await createInstalledServer();
    await writeFiles(dir, { 'bds-updater.json': '{ "keep": ["server.properties"] }' });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(await readText(dir, 'server.properties')).toBe(
      'server-name=My Server\ngamemode=creative\n',
    );
  });

  it('matches the paths in "keep" without regard to case', async () => {
    const dir = await createInstalledServer();
    await writeFiles(dir, {
      'bds-updater.json': '{ "keep": ["Behavior_Packs/Vanilla", "RELEASE-NOTES.TXT"] }',
      'behavior_packs/vanilla/manifest.json': 'customized',
      'release-notes.txt': 'my notes',
    });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(await readText(dir, 'behavior_packs/vanilla/manifest.json')).toBe('customized');
    expect(await readText(dir, 'release-notes.txt')).toBe('my notes');
  });

  it('leaves no temporary file after merging', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(await exists(dir, 'server.properties.bds-updater-tmp')).toBe(false);
    expect(await exists(dir, 'config/default/permissions.json.bds-updater-tmp')).toBe(false);
  });
});

describe('verifying the download', () => {
  it('verifies the SHA-1 and the size', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code, output).toBe(0);
    expect(output).toContain('Verified the download: SHA-1 and size');
  });

  it('fails when the SHA-1 does not match, and leaves the server as it was', async () => {
    const dir = await createInstalledServer('1.0.0');

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.1', yes: true });

    expect(code, output).toBe(1);
    expect(output).toContain(`expected SHA-1 ${'0'.repeat(40)}, but got `);
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.0.0');
    expect(await readCache(dir)).toMatchObject({ version: '1.0.0' });
    // 壊れたものを展開済みとして残さない
    expect(await exists(dir, '.launcher-cache/_bedrock_server/.VERSION')).toBe(false);
  });

  it('fails before downloading when the server sends another size', async () => {
    const dir = await createInstalledServer('1.0.0');

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.2', yes: true });

    expect(code, output).toBe(1);
    expect(output).toMatch(/expected \d+ bytes, but the server sends \d+ bytes/);
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.0.0');
  });

  it('fails instead of waiting forever when the zip is cut off', async () => {
    const dir = await createInstalledServer('1.0.0');

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.3', yes: true });

    expect(code, output).toBe(1);
    expect(output).toMatch(/expected \d+ bytes, but got \d+ bytes/);
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.0.0');
    expect(await readCache(dir)).toMatchObject({ version: '1.0.0' });
  });

  it('verifies only the size when no SHA-1 is published', async () => {
    const dir = await createInstalledServer('1.0.0');

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.6', yes: true });

    expect(code, output).toBe(0);
    expect(output).toContain('Verified the download: size');
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.1.6');
  });

  it.each([
    ['there is no manifest', '1.1.4'],
    ['the manifest has no usable value', '1.1.10'],
  ])('installs without verifying when %s', async (_, version) => {
    const dir = await createInstalledServer('1.0.0');

    const { code, output } = await runQuietly({ cwd: dir, target: version, yes: true });

    expect(code, output).toBe(0);
    expect(output).toContain('Could not verify the download');
    expect(await readText(dir, 'bedrock_server.exe')).toBe(`binary ${version}`);
  });
});

describe('downgrade', () => {
  it('refuses an older version with --yes alone', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: '1.0.0', yes: true });

    expect(code).toBe(1);
    expect(output).toContain('--allow-downgrade');
    expect(downloads()).toEqual([]);
    expect(await readCache(dir)).toMatchObject({ version: '1.1.0' });
  });

  it('installs an older version with --allow-downgrade', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({
      cwd: dir,
      target: '1.0.0',
      yes: true,
      allowDowngrade: true,
    });

    expect(code, output).toBe(0);
    expect(await readCache(dir)).toMatchObject({ version: '1.0.0' });
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.0.0');
  });
});

describe('errors', () => {
  it('requires a target with --yes', async () => {
    const dir = await createServerDir();

    const { code, output } = await runQuietly({ cwd: dir, yes: true });

    expect(code).toBe(1);
    expect(output).toContain('A version to install is required');
  });

  it('fails when the folder does not exist', async () => {
    const dir = await createServerDir();

    const { code } = await runQuietly({ cwd: `${dir}/missing`, target: STABLE, yes: true });

    expect(code).toBe(1);
  });

  it('fails for a version that is not in the list', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: '9.9.9', yes: true });

    expect(code).toBe(1);
    expect(output).toContain('"9.9.9" was not found');
  });

  it('fails when the version list cannot be fetched', async () => {
    const dir = await createInstalledServer();
    server.setVersionsStatus(500);

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code).toBe(1);
    expect(output).toContain('Failed to fetch version information: 500');
  });

  it('tells why the version list could not be reached', async () => {
    const dir = await createInstalledServer();
    const url = `${await closedUrl()}/versions.json`;
    vi.stubEnv(VERSIONS_URL_ENV, url);

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code).toBe(1);
    expect(output).toMatch(/Failed to fetch version information: .*ECONNREFUSED/);
    expect(output).toContain(url);
  });

  it('tells why the server could not be downloaded', async () => {
    const dir = await createInstalledServer();
    const base = await closedUrl();
    vi.stubEnv(DOWNLOAD_BASE_URL_ENV, base);

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code).toBe(1);
    expect(output).toMatch(/Failed to download bedrock server: .*ECONNREFUSED/);
    expect(output).toContain(`${base}/bin-`);
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.1.0');
  });

  it.each([
    ['{}', '"version" must be a version number such as 1.21.130.4'],
    ['{ "license": true, "version": "latest" }', '"version" must be a version number'],
    ['{ "version": "1.1.0" }', '"license" must be true or false'],
    ['null', 'it must be a JSON object'],
  ])('explains what is wrong with cache.json: %s', async (content, problem) => {
    const dir = await createInstalledServer();
    await writeFiles(dir, { '.launcher-cache/cache.json': content });

    const { code, output } = await runQuietly({ cwd: dir, target: STABLE, yes: true });

    expect(code).toBe(1);
    expect(output).toContain(`.launcher-cache/cache.json is invalid: ${problem}`);
    expect(output).toContain('Delete the file and run again.');
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.1.0');
  });

  it('leaves the server as it was when the download fails', async () => {
    const dir = await createInstalledServer();

    const { code, output } = await runQuietly({ cwd: dir, target: '1.1.5', yes: true });

    expect(code).toBe(1);
    expect(output).toContain('404');
    expect(await readCache(dir)).toMatchObject({ version: '1.1.0' });
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.1.0');
  });

  it('leaves the server as it was when the zip is broken', async () => {
    const dir = await createInstalledServer();

    const { code } = await runQuietly({ cwd: dir, target: '1.1.9', yes: true });

    expect(code).toBe(1);
    expect(await readCache(dir)).toMatchObject({ version: '1.1.0' });
    expect(await readText(dir, 'bedrock_server.exe')).toBe('binary 1.1.0');
  });
});
