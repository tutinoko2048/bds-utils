// fs-extra は CommonJS で、Node の ESM からは fs-extra 自身が足した関数 (ensureDir など) しか見えない。
// lstat や writeFile のような fs 由来の関数は見えず、ビルドしたものを Node で動かすと undefined になるので、
// そちらは node:fs/promises から取る
import { ensureDir, copy, move, pathExists, remove } from 'fs-extra';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

export async function safeRename(src: string, dst: string): Promise<void> {
  const parentDir = path.dirname(dst);
  await ensureDir(parentDir);

  // Remove destination if it exists
  if (await pathExists(dst)) {
    await remove(dst);
  }

  await move(src, dst);
}

export async function safeCopy(src: string, dst: string): Promise<void> {
  const parentDir = path.dirname(dst);
  await ensureDir(parentDir);

  // Remove destination if it exists
  if (await pathExists(dst)) {
    await remove(dst);
  }

  await copy(src, dst);
}

/**
 * あるかどうかを調べる。「ない」(ENOENT) とわかったときだけ false を返し、
 * 権限などで調べられないときは投げる。調べられないものを「ない」と扱うと、残すべきファイルを置き換えてしまう
 */
export async function existsStrict(target: string): Promise<boolean> {
  try {
    await fs.lstat(target);
    return true;
  } catch (e: any) {
    if (e?.code === 'ENOENT') return false;
    throw e;
  }
}

/**
 * 一時ファイルに書いてから置き換える。
 * 直接書くと、書いている途中で止まったときに元の中身が失われる
 */
export async function writeFileAtomic(file: string, content: string): Promise<void> {
  const temp = `${file}.bds-updater-tmp`;
  try {
    await fs.writeFile(temp, content);
    await fs.rename(temp, file);
  } catch (e) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw e;
  }
}
