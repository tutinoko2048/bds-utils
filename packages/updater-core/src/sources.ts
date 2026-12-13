import type { VersionInfo } from './types';

/**
 * 取得先を差し替える環境変数。テストや手元での動作確認で、本物の代わりに
 * ローカルの偽サーバーへ向けるために使う
 */
export const VERSIONS_URL_ENV = 'BDS_UPDATER_VERSIONS_URL';
export const DOWNLOAD_BASE_URL_ENV = 'BDS_UPDATER_DOWNLOAD_BASE_URL';

const DEFAULT_VERSIONS_URL =
  'https://raw.githubusercontent.com/Bedrock-OSS/BDS-Versions/main/versions.json';
const DEFAULT_DOWNLOAD_BASE_URL = 'https://www.minecraft.net/bedrockdedicatedserver';

/** バージョンの一覧 (versions.json) の URL */
export function getVersionsUrl(): string {
  return process.env[VERSIONS_URL_ENV] || DEFAULT_VERSIONS_URL;
}

/**
 * fetch が投げたエラーから、つながらなかった理由を取り出す。
 * fetch 自体のメッセージは "fetch failed" だけで、理由は cause に入っている
 */
export function describeFetchError(error: unknown): string {
  const cause = (error as { cause?: unknown } | null)?.cause as
    | { message?: string; code?: string; errors?: { message?: string }[] }
    | undefined;
  return (
    cause?.message ||
    // 複数のアドレスを試して全部だめだったときは、メッセージが空の AggregateError になる
    cause?.errors?.find((e) => e.message)?.message ||
    cause?.code ||
    (error instanceof Error ? error.message : String(error))
  );
}

/** サーバー本体の zip の URL */
export function getDownloadUrl(version: VersionInfo): string {
  const base = (process.env[DOWNLOAD_BASE_URL_ENV] || DEFAULT_DOWNLOAD_BASE_URL).replace(
    /\/+$/,
    '',
  );
  const platform = process.platform === 'win32' ? 'win' : 'linux';
  return `${base}/bin-${platform}${version.isPreview ? '-preview' : ''}/bedrock-server-${version.version}.zip`;
}
