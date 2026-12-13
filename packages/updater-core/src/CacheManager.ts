import * as fs from 'fs';
import * as path from 'path';
import { compare, validate } from 'compare-versions';
import pc from 'picocolors';

export class CacheManager {
  public cache!: LauncherCache;
  private readonly cwd: string;

  constructor(cwd: string = process.cwd()) {
    this.cwd = path.resolve(cwd);
  }

  get serverFolder(): string {
    return this.cwd;
  }

  get cacheFolder(): string {
    return path.join(this.cwd, './.launcher-cache');
  }

  get cacheFile(): string {
    return path.join(this.cacheFolder, 'cache.json');
  }

  get cachedServerFolder(): string {
    return path.join(this.cacheFolder, '_bedrock_server');
  }

  get versionFile(): string {
    return path.join(this.cachedServerFolder, '.VERSION');
  }

  init(): void {
    if (!fs.existsSync(this.cacheFolder)) {
      fs.mkdirSync(this.cacheFolder);
      console.log(pc.dim('- Created cache folder'));
    }
  }

  private save() {
    fs.writeFileSync(this.cacheFile, JSON.stringify(this.cache, null, 2), 'utf8');
  }

  public load(): void {
    if (!fs.existsSync(this.cacheFile)) {
      this.cache = {
        license: false,
        version: '0.0.0',
      };
      this.save();
    } else {
      try {
        this.cache = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
      } catch (error) {
        throw new Error(`Failed to load cache file, try deleting .launcher-cache/cache.json`, {
          cause: error,
        });
      }
      this.validate();
    }
  }

  /** 中身が欠けたまま進むと、バージョンの比較で原因のわからないエラーになる */
  private validate(): void {
    const cache: Partial<Record<keyof LauncherCache, unknown>> | null = this.cache;
    let problem: string | undefined;
    if (typeof cache !== 'object' || cache === null || Array.isArray(cache)) {
      problem = 'it must be a JSON object';
    } else if (typeof cache.version !== 'string' || !validate(cache.version)) {
      problem = '"version" must be a version number such as 1.21.130.4';
    } else if (typeof cache.license !== 'boolean') {
      problem = '"license" must be true or false';
    }
    if (problem) {
      throw new Error(
        `.launcher-cache/cache.json is invalid: ${problem}\nDelete the file and run again.`,
      );
    }
  }

  public getLicense(): boolean {
    return this.cache.license;
  }

  public setLicense(license: boolean): void {
    this.cache.license = license;
    this.save();
  }

  public getVersion(): string | undefined {
    return this.cache.version;
  }

  public setVersion(version: string): void {
    this.cache.version = version;
    this.save();
  }

  public updateAvailable(newVersion: string): boolean {
    return compare(newVersion, this.cache.version, '>');
  }

  public isVersionCached(version: string): boolean {
    if (!fs.existsSync(this.versionFile)) {
      return false;
    }
    try {
      const cachedVersion = fs.readFileSync(this.versionFile, 'utf8').trim();
      return cachedVersion === version;
    } catch (error) {
      console.warn(pc.yellow('Failed to read version file.\n'), error);
      return false;
    }
  }

  public markVersionDownloaded(version: string): void {
    if (!fs.existsSync(this.cachedServerFolder)) {
      fs.mkdirSync(this.cachedServerFolder, { recursive: true });
    }
    fs.writeFileSync(this.versionFile, version, 'utf8');
  }

  /**
   * 展開済みキャッシュを「使えるもの」として扱うのをやめる。
   * 中身を鯖フォルダへ移し始めると欠けていくので、その前に呼ぶ
   */
  public unmarkVersionDownloaded(): void {
    fs.rmSync(this.versionFile, { force: true });
  }

  public clearCache(): void {
    if (fs.existsSync(this.cachedServerFolder)) {
      fs.rmSync(this.cachedServerFolder, { recursive: true, force: true });
    }
  }
}

export interface LauncherCache {
  license: boolean;
  version: string;
}
