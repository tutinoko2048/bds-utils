import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { BinaryStream, Endianness } from '@serenityjs/binarystream';
import { ByteTag, CompoundTag } from '@serenityjs/nbt';
import { LevelDat, type PackData } from '../src/server';

const tempDirs: string[] = [];

export interface WorldOptions {
  /** level.dat の experiments に入れる値 */
  experiments?: Record<string, number>;
  /** level.dat の educationFeaturesEnabled。省略するとキーごと入れない */
  education?: number;
  behaviorPacks?: PackData[];
  resourcePacks?: PackData[];
}

export interface ServerOptions {
  /** server.properties の level-name */
  levelName?: string;
  /** worlds/ の下のフォルダ名とその中身。省略すると worlds/ を作らない */
  worlds?: Record<string, WorldOptions>;
  /** 鯖フォルダからの相対パスと中身 */
  files?: Record<string, string>;
}

/** テスト用の鯖フォルダを一時ディレクトリに作る */
export function createServerDir(options: ServerOptions = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bds-utils-test-'));
  tempDirs.push(dir);

  writeFile(dir, 'server.properties', `level-name=${options.levelName ?? 'Bedrock level'}\n`);
  for (const [name, world] of Object.entries(options.worlds ?? {})) createWorld(dir, name, world);
  for (const [file, content] of Object.entries(options.files ?? {})) writeFile(dir, file, content);

  return dir;
}

export function removeTempDirs(): void {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}

function createWorld(serverDir: string, name: string, options: WorldOptions): void {
  const worldDir = path.join(serverDir, 'worlds', name);
  fs.mkdirSync(path.join(worldDir, 'db'), { recursive: true });
  writeFile(worldDir, 'levelname.txt', name);

  const levelDat = createLevelDat(options);
  fs.writeFileSync(path.join(worldDir, 'level.dat'), levelDat);
  fs.writeFileSync(path.join(worldDir, 'level.dat_old'), levelDat);

  if (options.behaviorPacks) {
    writeFile(worldDir, 'world_behavior_packs.json', JSON.stringify(options.behaviorPacks));
  }
  if (options.resourcePacks) {
    writeFile(worldDir, 'world_resource_packs.json', JSON.stringify(options.resourcePacks));
  }
}

/** LevelDat と同じ形で level.dat を作る */
function createLevelDat({ experiments = {}, education }: WorldOptions): Buffer {
  const experimentsTag = new CompoundTag();
  for (const [key, value] of Object.entries(experiments)) {
    experimentsTag.set(key, new ByteTag(value));
  }

  const root = new CompoundTag();
  root.set('experiments', experimentsTag);
  if (education !== undefined) root.set('educationFeaturesEnabled', new ByteTag(education));

  const data = new CompoundTag();
  data.set('', root);

  const nbtStream = new BinaryStream();
  CompoundTag.write(nbtStream, data, {
    name: false,
    type: false,
    varint: false,
    endian: Endianness.Little,
  });
  const nbt = nbtStream.getBuffer();

  const stream = new BinaryStream();
  stream.writeInt32(10, Endianness.Little);
  stream.writeInt32(nbt.byteLength, Endianness.Little);
  stream.write(nbt);
  return stream.getBuffer();
}

/** level.dat の experiments と educationFeaturesEnabled を読む */
export function readLevelDat(serverDir: string, world: string): Record<string, number> {
  const root = new LevelDat(path.join(serverDir, 'worlds', world, 'level.dat')).getRootTag();
  const values: Record<string, number> = {};
  for (const [key, tag] of root.get<CompoundTag>('experiments') ?? []) {
    values[key] = Number(tag.valueOf());
  }
  const education = root.get<ByteTag>('educationFeaturesEnabled');
  if (education) values.educationFeaturesEnabled = Number(education.valueOf());
  return values;
}

/**
 * manifest.json だけのパックを作り、そのフォルダを返す
 * @param scriptModules dependencies に module_name で書くモジュール
 */
export function createPack(
  serverDir: string,
  relativePath: string,
  uuid: string,
  version: [number, number, number],
  scriptModules: string[] = [],
): string {
  const packDir = path.join(serverDir, relativePath);
  writeFile(
    packDir,
    'manifest.json',
    JSON.stringify({
      format_version: 2,
      header: { name: path.basename(packDir), description: '', uuid, version },
      modules: [],
      dependencies: scriptModules.map((module_name) => ({ module_name, version: '2.0.0' })),
    }),
  );
  return packDir;
}

export function readJson(serverDir: string, file: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(serverDir, file), 'utf8'));
}

export function writeFile(dir: string, file: string, content: string): void {
  const filePath = path.join(dir, file);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

/** process.stdin が端末でないものとして `run` を実行する */
export function withoutTerminal<T>(run: () => Promise<T>): Promise<T> {
  return withStdinIsTTY(undefined, run);
}

/** process.stdin が端末であるものとして `run` を実行する。プロンプトはモックしておく */
export function withTerminal<T>(run: () => Promise<T>): Promise<T> {
  return withStdinIsTTY(true, run);
}

async function withStdinIsTTY<T>(isTTY: true | undefined, run: () => Promise<T>): Promise<T> {
  const original = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
  Object.defineProperty(process.stdin, 'isTTY', { value: isTTY, configurable: true });
  try {
    return await run();
  } finally {
    if (original) Object.defineProperty(process.stdin, 'isTTY', original);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
  }
}
