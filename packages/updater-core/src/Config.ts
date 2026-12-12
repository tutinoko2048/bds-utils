import * as fs from 'node:fs';
import * as path from 'node:path';
import * as jsonc from 'jsonc-parser';

/** 鯖フォルダに置く設定ファイルの名前。`.launcher-cache/` は消してよいキャッシュなので、その外に置く */
export const CONFIG_FILE_NAME = 'bds-updater.json';

export interface UpdaterConfig {
  /** バージョンを入れ替えても上書きしないファイルやフォルダ。鯖フォルダからの相対パス */
  keep: string[];
}

/** 設定ファイルを読む。ないときは既定の設定を返す */
export function loadConfig(serverFolder: string): UpdaterConfig {
  const file = path.join(serverFolder, CONFIG_FILE_NAME);
  if (!fs.existsSync(file)) return { keep: [] };

  const errors: jsonc.ParseError[] = [];
  const data: unknown = jsonc.parse(fs.readFileSync(file, 'utf8'), errors, {
    allowTrailingComma: true,
  });
  if (errors.length > 0) {
    const { error, offset } = errors[0]!;
    throw new Error(
      `Failed to parse ${CONFIG_FILE_NAME}: ${jsonc.printParseErrorCode(error)} at offset ${offset}`,
    );
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(`${CONFIG_FILE_NAME} must be a JSON object`);
  }

  const { keep = [] } = data as { keep?: unknown };
  if (!Array.isArray(keep) || keep.some((item) => typeof item !== 'string')) {
    throw new Error(`"keep" in ${CONFIG_FILE_NAME} must be an array of paths`);
  }

  return { keep: keep.map((item: string) => normalizeKeepPath(item)) };
}

function normalizeKeepPath(item: string): string {
  const normalized = path.normalize(item.trim()).replace(/[\\/]+$/, '');
  if (
    !normalized ||
    normalized === '.' ||
    path.isAbsolute(normalized) ||
    normalized.split(/[\\/]/).includes('..')
  ) {
    throw new Error(
      `Invalid path in "keep" of ${CONFIG_FILE_NAME}: "${item}" (use a path relative to the server folder)`,
    );
  }
  return normalized;
}
