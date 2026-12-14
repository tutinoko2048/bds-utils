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

/** 配布されている zip の、照合に使う情報。古いバージョンには SHA-1 がなく、サイズだけがある */
export interface PackageChecksum {
  sha1?: string;
  size?: number;
}

/**
 * バージョンごとのマニフェストの URL。versions.json と同じ場所の
 * `windows/1.26.70.3.json` や `linux_preview/1.27.0.22.json` に置かれている
 */
export function getManifestUrl(version: VersionInfo): string {
  const platform = process.platform === 'win32' ? 'windows' : 'linux';
  const folder = `${platform}${version.isPreview ? '_preview' : ''}`;
  return new URL(`${folder}/${version.version}.json`, getVersionsUrl()).href;
}

/**
 * 配布されている zip の SHA-1 とサイズを取る。
 * 取れないときや書かれていないときは、その項目を空にして返す。照合できないだけで、入れるのは止めない
 */
export async function fetchPackageChecksum(version: VersionInfo): Promise<PackageChecksum> {
  let manifest: { sha1?: unknown; size_in_bytes?: unknown } | null;
  try {
    const res = await fetch(getManifestUrl(version), { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return {};
    manifest = (await res.json()) as typeof manifest;
  } catch {
    return {};
  }

  const { sha1, size_in_bytes: size } = manifest ?? {};
  return {
    sha1: typeof sha1 === 'string' && /^[0-9a-f]{40}$/i.test(sha1) ? sha1.toLowerCase() : undefined,
    size: typeof size === 'number' && Number.isSafeInteger(size) && size > 0 ? size : undefined,
  };
}
