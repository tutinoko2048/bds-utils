import * as fs from 'node:fs';
import * as path from 'node:path';
import type { VersionInfo } from './types';

/**
 * Endstone が BDS のバージョンを記録するファイル。Endstone のランチャーは起動前にこれを読み、
 * 対応バージョンより古ければ入れ替えを提案し、新しければ起動を止める。
 * BDS を入れ替えてもこれが古いままだと、新しい BDS を古いバージョンへ巻き戻されることがある
 */
export const ENDSTONE_VERSION_FILE = 'version.txt';

/** Endstone の設定ファイル。ランチャーを通さずに起動していて version.txt がない鯖でも置かれている */
export const ENDSTONE_CONFIG_FILE = 'endstone.toml';

/**
 * BDS のバージョンを、Endstone が version.txt に書く形に直す。
 * - 1.26 以降: 先頭の `1.` と 4 桁目を落とす (1.26.65.1 → 26.65)
 * - 1.21 まで: 4 桁目だけを落とす (1.21.130.4 → 1.21.130)
 * - プレビュー版: 4 桁目を `-preview.N` で付ける (1.27.0.22 → 27.0-preview.22)
 */
export function toEndstoneVersion({ version, isPreview }: VersionInfo): string {
  const match = version.match(/^1\.(\d+)\.(\d+)\.(\d+)$/);
  if (!match) {
    throw new Error(`Cannot convert ${version} to the version format of Endstone`);
  }
  const [, minor, patch, revision] = match;
  const base = Number(minor) >= 26 ? `${minor}.${patch}` : `1.${minor}.${patch}`;
  return isPreview ? `${base}-preview.${revision}` : base;
}

/** version.txt か endstone.toml があれば、Endstone を使っている鯖フォルダとみなす */
export function usesEndstone(serverFolder: string): boolean {
  return [ENDSTONE_VERSION_FILE, ENDSTONE_CONFIG_FILE].some((file) =>
    fs.existsSync(path.join(serverFolder, file)),
  );
}

/** Endstone と同じく、末尾に改行を付けずに書く */
export function writeEndstoneVersion(serverFolder: string, endstoneVersion: string): void {
  fs.writeFileSync(path.join(serverFolder, ENDSTONE_VERSION_FILE), endstoneVersion, 'utf8');
}
