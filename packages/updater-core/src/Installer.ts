import { createHash } from 'node:crypto';
import * as path from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import * as unzip from 'unzip-stream';
import pc from 'picocolors';

import type { CacheManager } from './CacheManager';
import { CONFIG_FILE_NAME, loadConfig } from './Config';
import {
  packetLimitConfigMerger,
  permissionsJsonMerger,
  serverPropertiesMerger,
  type MergeInfo,
} from './Merge';
import { describeFetchError, fetchPackageChecksum, getDownloadUrl } from './sources';
import type { VersionInfo } from './types';
import { existsStrict, safeRename, writeFileAtomic } from './utils/fsExtra';
import { ProgressBar } from './progress';
import { FileProgressTracker } from './file-progress';

const KEEP_ITEMS: [string, MergeInfo][] = [
  // 配布物には入っていないが、入っていたとしても利用者のワールドは絶対に置き換えない
  ['worlds', {}],
  ['allowlist.json', {}],
  ['permissions.json', {}],
  ['whitelist.json', {}],
  ['server.properties', serverPropertiesMerger],
  ['config/default/permissions.json', permissionsJsonMerger],
  ['packetlimitconfig.json', packetLimitConfigMerger],
];

KEEP_ITEMS.forEach((item) => (item[0] = path.normalize(item[0])));

/**
 * 保持対象のパスを比べるときの形。大文字と小文字を区別しない。
 * 区別すると、Windows で書き方が違うだけの保持対象が一致せず、置き換えられてしまう
 */
const keepKey = (p: string) => p.toLowerCase();

export class Installer {
  /**
   * 組み込みの保持・マージ対象に、設定ファイルで足した保持対象を加えたもの。
   * 組み込みではマージするものも、設定ファイルに書かれていればマージせずそのまま残す
   */
  private readonly keepItems: [string, MergeInfo][];

  constructor(
    private cacheManager: CacheManager,
    extraKeepItems: string[] = [],
  ) {
    const extra = new Set(extraKeepItems.map((p) => keepKey(p)));
    this.keepItems = [
      ...KEEP_ITEMS.filter(([p]) => !extra.has(keepKey(p))),
      ...extraKeepItems.map((p): [string, MergeInfo] => [p, {}]),
    ];
  }

  private get newServerFolder(): string {
    return this.cacheManager.cachedServerFolder;
  }

  public static async install(version: VersionInfo, cacheManager: CacheManager): Promise<void> {
    const config = loadConfig(cacheManager.serverFolder);
    if (config.keep.length > 0) {
      console.log(pc.dim(`- Keeping items from ${CONFIG_FILE_NAME}: ${config.keep.join(', ')}`));
    }
    const installer = new Installer(cacheManager, config.keep);

    if (cacheManager.isVersionCached(version.version)) {
      console.log(pc.yellow(`📦 Using cached version: ${version.version}`));
    } else {
      // 別バージョンや、途中で止まった展開・配置の残りが混ざらないよう、空にしてから展開する
      cacheManager.clearCache();
      await installer.downloadAndExtractServer(version);
      console.log(pc.green('✅ Download completed'));
      cacheManager.markVersionDownloaded(version.version);
    }

    console.log();
    console.log(pc.cyan('🔄 Updating server files...'));
    // 配置はコピーではなく移動なので、始めるとキャッシュは欠けていく。
    // 途中で失敗したあとの再試行で欠けたキャッシュを使わないよう、先に印を消す (再試行ではダウンロードし直す)
    cacheManager.unmarkVersionDownloaded();
    await installer.updateFiles();
    console.log(pc.green('✅ All files updated'));

    if (process.platform !== 'win32') {
      const bedrockServer = path.join(cacheManager.serverFolder, 'bedrock_server');
      const currentMode = (await fs.stat(bedrockServer)).mode;
      await fs.chmod(bedrockServer, currentMode | fs.constants.S_IXUSR);
      console.log(pc.blue('\n🔧 Added execute permission to bedrock_server'));
    }

    // Clear cache after successful installation
    console.log(pc.dim('\n🧹 Cleaning up cache...'));
    cacheManager.clearCache();
  }

  async downloadAndExtractServer(version: VersionInfo): Promise<void> {
    const url = getDownloadUrl(version);

    console.log(pc.dim(`URL: ${url}`));
    console.log();

    // 途中で切れたり壊れたりした zip を入れないよう、配布元が出している値と照合する
    const expected = await fetchPackageChecksum(version);
    const broken = (detail: string) =>
      new Error(`The downloaded server package is broken: ${detail}\nTry again.\n${url}`);

    let res: Response;
    try {
      res = await fetch(url);
    } catch (e) {
      throw new Error(`Failed to download bedrock server: ${describeFetchError(e)}\n${url}`, {
        cause: e,
      });
    }
    if (!res.ok || !res.body) {
      throw new Error(`Failed to fetch bedrock server: ${res.status} ${res.statusText}\n${url}`);
    }

    const totalBytes = Number(res.headers.get('content-length'));
    // サイズが違うとわかっているものは、受け取り始める前に止める
    if (expected.size !== undefined && totalBytes > 0 && totalBytes !== expected.size) {
      await res.body.cancel();
      throw broken(`expected ${expected.size} bytes, but the server sends ${totalBytes} bytes.`);
    }
    const progressBar = new ProgressBar('📥 Downloading server', totalBytes);

    let downloadedBytes = 0;
    const hash = expected.sha1 === undefined ? undefined : createHash('sha1');
    const progressStream = new Transform({
      transform(chunk, _, cb) {
        downloadedBytes += chunk.length;
        hash?.update(chunk);
        progressBar.update(downloadedBytes);
        cb(null, chunk);
      },
      // 受け取り終えたところで照合する。ここで失敗させると、展開が終わるのを待たずに全体が止まる
      flush(cb) {
        if (expected.size !== undefined && downloadedBytes !== expected.size) {
          return cb(broken(`expected ${expected.size} bytes, but got ${downloadedBytes} bytes.`));
        }
        const actual = hash?.digest('hex');
        if (actual !== expected.sha1) {
          return cb(broken(`expected SHA-1 ${expected.sha1}, but got ${actual}.`));
        }
        cb();
      },
    });

    const writeStream = new Writable({
      objectMode: true,
      write: (entry: unzip.Entry, _, cb) => {
        const processEntry = async () => {
          const filePath = path.join(this.newServerFolder, entry.path);
          // unzip-stream が `..` を無害にするが、キャッシュの外 (鯖フォルダのワールドなど) へ
          // 書き出さないことはここでも確かめる
          if (!filePath.startsWith(this.newServerFolder + path.sep)) {
            throw new Error(`Unsafe path in the server package: ${entry.path}`);
          }

          if (entry.type === 'Directory') {
            await fs.mkdir(filePath, { recursive: true });
            entry.autodrain();
            return;
          }

          await fs.mkdir(path.dirname(filePath), { recursive: true });

          await pipeline(entry, createWriteStream(filePath));
        };

        processEntry()
          .then(() => cb())
          .catch(cb);
      },
    });

    try {
      await pipeline(Readable.fromWeb(res.body), progressStream, unzip.Parse(), writeStream);
    } finally {
      progressBar.stop();
    }

    const verified = [expected.sha1 && 'SHA-1', expected.size && 'size'].filter(Boolean);
    console.log(
      pc.dim(
        verified.length > 0
          ? `- Verified the download: ${verified.join(' and ')}`
          : '- Could not verify the download: no checksum is available for this version',
      ),
    );
  }

  async updateFiles() {
    const context: ScanContext = {
      tracker: new FileProgressTracker(),
      tasks: [],
      errors: [],
    };
    try {
      await this.scanDir(this.newServerFolder, '', context);
    } finally {
      // 走査が途中で止まっても、始めた移動とマージが終わるまで待ってから戻る
      await Promise.all(context.tasks);
      context.tracker.finish();
    }

    if (context.errors.length > 0) {
      throw new Error(`Failed to update files:\n${context.errors.join('\n')}`);
    }
  }

  /**
   * フォルダを走査して、移動とマージを `context.tasks` に積む。
   * 個々の失敗は `context.errors` に集めるだけで投げない。待つのと報告は `updateFiles` が行う
   */
  private async scanDir(base: string, paths: string, context: ScanContext) {
    const { tracker, tasks, errors } = context;
    const basePath = path.join(base, paths);

    for (const item of await fs.readdir(basePath, { withFileTypes: true })) {
      const relPath = path.join(paths, item.name);
      const newPath = path.join(base, relPath);

      // Skip .VERSION file (used for cache management)
      if (item.name === '.VERSION') {
        continue;
      }

      // 保持対象そのもの。フォルダならその配下を丸ごと残す
      const relKey = keepKey(relPath);
      const ITEM = this.keepItems.find(([p]) => keepKey(p) === relKey);
      // 配下に保持対象があるフォルダは、中に入って 1 つずつ判定する
      if (!ITEM && item.isDirectory()) {
        const hasKeptChild = this.keepItems.some(([p]) => keepKey(p).startsWith(relKey + path.sep));
        if (hasKeptChild) {
          await this.scanDir(base, relPath, context);
          continue;
        }
      }

      const oldPath = path.join(this.cacheManager.serverFolder, paths, item.name);
      // 「ない」と確かめられたときだけ置き換える。確かめられないときは投げて止める
      const exists = await existsStrict(oldPath);

      // true: keep
      let result: true | undefined | Promise<string>;
      if (ITEM && exists) {
        result = true;
        const info = ITEM[1];
        // 置き換えるときは呼ばない。呼ぶと失敗が誰にも待たれず、未処理の reject になる
        if (!item.isDirectory() && info.onFile) {
          result = info.onFile(newPath, this.cacheManager.serverFolder);
        }
      }

      if (result === undefined) {
        // replace
        tracker.addItem(item.name, 'REPLACE');
        tasks.push(
          (async () => {
            tracker.startProcessing(item.name);
            try {
              // キャッシュは同じドライブにあるので、移動なら中身を書き直さずに済む
              await safeRename(newPath, oldPath);
              tracker.completeItem(item.name);
            } catch (err: any) {
              const errorMsg = `Failed to replace ${item.name}: ${err.message}`;
              tracker.errorItem(item.name, errorMsg);
              errors.push(errorMsg);
            }
          })(),
        );
      } else if (result === true) {
        // keep
        tracker.addItem(ITEM![0], 'KEEP');
        // KEEPは即座に完了
        tracker.completeItem(ITEM![0]);
      } else {
        // merge
        tracker.addItem(ITEM![0], 'MERGE');
        tasks.push(
          (async () => {
            tracker.startProcessing(ITEM![0]);
            try {
              const value = await result;
              await writeFileAtomic(oldPath, value);
              tracker.completeItem(ITEM![0]);
            } catch (err: any) {
              const errorMsg = `Failed to merge ${item.name}: ${err.message}`;
              tracker.errorItem(ITEM![0], errorMsg);
              errors.push(errorMsg);
            }
          })(),
        );
      }
    }
  }
}

interface ScanContext {
  tracker: FileProgressTracker;
  /** 始めた移動とマージ。失敗は中で拾うので reject しない */
  tasks: Promise<void>[];
  errors: string[];
}
