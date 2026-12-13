import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import JSZip from 'jszip';
import { vi } from 'vite-plus/test';
import type { VersionList } from '../src/types';
import { runUpdater } from '../src/updater';
import type { UpdaterOptions } from '../src/cli';
import { DOWNLOAD_BASE_URL_ENV, VERSIONS_URL_ENV } from '../src/sources';

/** 鯖フォルダからの相対パスと中身 */
export type Files = Record<string, string>;

/** 本物の BDS の zip を小さくまねたファイル一式 */
export function serverFiles(version: string, overrides: Files = {}): Files {
  return {
    'bedrock_server.exe': `binary ${version}`,
    bedrock_server: `binary ${version}`,
    'release-notes.txt': `release notes ${version}`,
    'server.properties': 'server-name=Dedicated Server\ngamemode=survival\n',
    'allowlist.json': '[]',
    'permissions.json': '[]',
    'config/default/permissions.json': JSON.stringify(
      { allowed_modules: ['@minecraft/server'] },
      null,
      2,
    ),
    'behavior_packs/vanilla/manifest.json': `{"version":"${version}"}`,
    ...overrides,
  };
}

export async function createZip(files: Files): Promise<Buffer> {
  const zip = new JSZip();
  for (const [file, content] of Object.entries(files)) zip.file(file, content);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export interface FakeServerOptions {
  versions: VersionList;
  /** バージョンごとの zip の中身。Buffer ならそのまま返す (壊れた zip を返すときなど) */
  builds: Record<string, Files | Buffer>;
  /**
   * バージョンごとのマニフェストの中身。指定しなければ、返す zip に合った SHA-1 とサイズを返す。
   * null ならマニフェストがない (404)
   */
  manifests?: Record<string, object | null>;
  /** zip を content-length なしで返すバージョン */
  withoutContentLength?: string[];
}

export interface FakeServer {
  url: string;
  /** 受けたリクエストのパス */
  requests: string[];
  /** versions.json を返すときの HTTP ステータスを変える */
  setVersionsStatus(status: number): void;
  /** 取得先の環境変数をこの偽サーバーへ向ける */
  stubEnv(): void;
  close(): Promise<void>;
}

/** versions.json とサーバーの zip を返す偽サーバーをローカルに立てる */
export async function startFakeServer(options: FakeServerOptions): Promise<FakeServer> {
  const zips = new Map<string, Buffer>();
  for (const [version, build] of Object.entries(options.builds)) {
    zips.set(version, Buffer.isBuffer(build) ? build : await createZip(build));
  }

  const requests: string[] = [];
  let versionsStatus = 200;

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    requests.push(url);

    if (url === '/versions.json') {
      res.writeHead(versionsStatus, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ windows: options.versions, linux: options.versions }));
      return;
    }

    const manifestMatch = url.match(/^\/(?:windows|linux)(?:_preview)?\/(.+)\.json$/);
    if (manifestMatch) {
      const version = manifestMatch[1]!;
      const built = zips.get(version);
      const manifest =
        options.manifests && version in options.manifests
          ? options.manifests[version]
          : built && {
              sha1: createHash('sha1').update(built).digest('hex'),
              size_in_bytes: built.length,
            };
      if (!manifest) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(manifest));
      return;
    }

    const match = url.match(/^\/bin-(?:win|linux)(?:-preview)?\/bedrock-server-(.+)\.zip$/);
    const zip = match && zips.get(match[1]!);
    if (!zip) {
      res.writeHead(404).end();
      return;
    }
    if (options.withoutContentLength?.includes(match![1]!)) {
      res.writeHead(200, { 'content-type': 'application/zip' });
    } else {
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': zip.length });
    }
    res.end(zip);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;

  return {
    url,
    requests,
    setVersionsStatus(status) {
      versionsStatus = status;
    },
    stubEnv() {
      vi.stubEnv(VERSIONS_URL_ENV, `${url}/versions.json`);
      vi.stubEnv(DOWNLOAD_BASE_URL_ENV, url);
    },
    close: () =>
      new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

const tempDirs: string[] = [];

export interface ServerDirOptions {
  /** 入っているバージョン。指定すると .launcher-cache/cache.json を作る */
  version?: string;
  /** EULA に同意済みか。既定は true */
  license?: boolean;
  files?: Files;
}

/** テスト用の鯖フォルダを一時ディレクトリに作る */
export async function createServerDir(options: ServerDirOptions = {}): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bds-updater-test-'));
  tempDirs.push(dir);

  await writeFiles(dir, options.files ?? {});
  if (options.version) {
    await writeFiles(dir, {
      '.launcher-cache/cache.json': JSON.stringify({
        license: options.license ?? true,
        version: options.version,
      }),
    });
  }
  return dir;
}

export async function removeTempDirs(): Promise<void> {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
}

export async function writeFiles(dir: string, files: Files): Promise<void> {
  for (const [file, content] of Object.entries(files)) {
    const filePath = path.join(dir, file);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content);
  }
}

export async function readText(dir: string, file: string): Promise<string | undefined> {
  return fs.readFile(path.join(dir, file), 'utf8').catch(() => undefined);
}

export async function exists(dir: string, file: string): Promise<boolean> {
  return fs.access(path.join(dir, file)).then(
    () => true,
    () => false,
  );
}

export async function readCache(dir: string): Promise<{ license: boolean; version: string }> {
  return JSON.parse((await readText(dir, '.launcher-cache/cache.json')) ?? 'null');
}

export interface RunResult {
  code: number;
  /** 色などの制御文字を除いた、画面に出た文字すべて */
  output: string;
}

/**
 * 出力を画面に出さずに updater を動かす。
 * 対話の確認に入るとテストが止まるので、`yes` か `allowDowngrade` で確認を避けること
 */
export async function runQuietly(
  options: Partial<UpdaterOptions> & { cwd: string },
): Promise<RunResult> {
  const chunks: string[] = [];
  const capture = (...args: unknown[]) => {
    chunks.push(`${args.map(String).join(' ')}\n`);
  };
  const spies = [
    vi.spyOn(console, 'log').mockImplementation(capture),
    vi.spyOn(console, 'error').mockImplementation(capture),
    vi.spyOn(console, 'warn').mockImplementation(capture),
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      chunks.push(String(chunk));
      return true;
    }),
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      chunks.push(String(chunk));
      return true;
    }),
  ];

  try {
    const code = await runUpdater({ debug: false, ...options });
    return { code, output: stripVTControlCharacters(chunks.join('')) };
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}
