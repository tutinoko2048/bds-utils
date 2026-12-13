import * as fs from 'fs';
import * as path from 'path';
import pc from 'picocolors';
import { compare, validate } from 'compare-versions';
import { CacheManager } from './CacheManager';
import {
  ENDSTONE_VERSION_FILE,
  toEndstoneVersion,
  usesEndstone,
  writeEndstoneVersion,
} from './endstone';
import { Installer } from './Installer';
import { describeFetchError, getVersionsUrl } from './sources';
import type { VersionList, ServerBuildInfo, VersionInfo } from './types';
import {
  askAction,
  askDowngrade,
  askLicense,
  askVersion,
  createSpinner,
  formatSuccess,
  formatError,
  formatInfo,
  formatWarning,
  printLicenseTerms,
  Action,
  type UpdaterOptions,
} from './cli';

enum SwitchVersionReason {
  Update = 'updated',
  Switch = 'switched',
}

class ServerUpdater {
  cacheManager!: CacheManager;
  private readonly cwd: string;
  private readonly options: UpdaterOptions;

  versionList: VersionList | undefined;

  constructor(cwd: string, options: UpdaterOptions) {
    this.cwd = cwd;
    this.options = options;
    console.log(pc.dim(`- Working directory: ${cwd}`));
  }

  private init() {
    if (!this.cacheManager) {
      this.cacheManager = new CacheManager(this.cwd);
      this.cacheManager.init();
    }
  }

  async run(): Promise<void> {
    if (this.options.target === undefined && this.options.yes) {
      throw new Error(
        'A version to install is required with --yes: "stable", "preview" or a version number',
      );
    }

    this.init();
    this.cacheManager.load();

    console.log('');
    const spinner = createSpinner('Checking for updates...');

    spinner.start();
    const { updateAvailable, latestVersion } = await this.checkUpdate().finally(() => {
      spinner.stop();
    });

    if (this.options.target !== undefined) {
      await this.installTarget(this.options.target);
      return;
    }

    if (updateAvailable) {
      console.log(
        formatInfo(
          `New version available: ${pc.bold(latestVersion)} ${pc.dim(`(current: ${this.cacheManager.getVersion()})`)}`,
        ),
      );
    } else {
      console.log(
        formatSuccess(
          `Bedrock server is up to date! ${pc.dim(`(${this.cacheManager.getVersion()})`)}`,
        ),
      );
    }
    console.log();

    const action = await askAction(updateAvailable);
    switch (action) {
      case Action.Update:
        await this.switchVersion({ version: latestVersion }, SwitchVersionReason.Update);
        break;
      case Action.Switch:
        const versionInfo = await askVersion(this.versionList!);
        console.log(
          formatInfo(
            `Selected: ${versionInfo.version}${versionInfo.isPreview ? ' (preview)' : ''}`,
          ),
        );
        await this.switchVersion(versionInfo, SwitchVersionReason.Switch);
        break;
      case Action.Nothing:
        console.log(formatInfo('No changes made.'));
        break;
    }
  }

  /** 引数で指定されたバージョンを、バージョンの選択を挟まずに入れる */
  private async installTarget(target: string): Promise<void> {
    const versionInfo = this.resolveTarget(target);
    const label = `${versionInfo.version}${versionInfo.isPreview ? ' (preview)' : ''}`;

    if (versionInfo.version === this.cacheManager.getVersion() && !this.options.force) {
      console.log(
        formatSuccess(`${label} is already installed. ${pc.dim('(use --force to reinstall)')}`),
      );
      return;
    }

    console.log(formatInfo(`Target: ${label}`));
    const reason = this.cacheManager.updateAvailable(versionInfo.version)
      ? SwitchVersionReason.Update
      : SwitchVersionReason.Switch;
    await this.switchVersion(versionInfo, reason);
  }

  resolveTarget(target: string): VersionInfo {
    const versionList = this.versionList!;
    const value = target.trim();

    switch (value.toLowerCase()) {
      case 'stable':
      case 'latest': // alias of stable
        return { version: versionList.stable };
      case 'preview':
        return { version: versionList.preview, isPreview: true };
    }

    if (versionList.versions.includes(value)) return { version: value };
    if (versionList.preview_versions.includes(value)) return { version: value, isPreview: true };

    throw new Error(`Version "${value}" was not found in the list of available versions`);
  }

  async checkUpdate() {
    this.init();
    const buildInfo = await this.fetchBuildInfo();
    const os = process.platform === 'win32' ? 'windows' : 'linux';
    this.versionList = buildInfo[os];
    const latestVersion = this.versionList.stable;
    return {
      updateAvailable: this.cacheManager.updateAvailable(latestVersion),
      latestVersion,
    };
  }

  async switchVersion(versionInfo: VersionInfo, reason: SwitchVersionReason) {
    this.init();
    if (!(await this.checkDowngrade(versionInfo.version))) {
      console.log(formatInfo('No changes made.'));
      return;
    }
    await this.checkLicense();

    // 書く内容は入れる前に決めておき、変換できないときは何も変えずに止める
    const serverFolder = this.cacheManager.serverFolder;
    const endstoneVersion = usesEndstone(serverFolder) ? toEndstoneVersion(versionInfo) : undefined;

    console.log('');
    console.log(
      formatInfo(
        `Installing ${versionInfo.version}${versionInfo.isPreview ? ' (preview)' : ''}...`,
      ),
    );

    await Installer.install(versionInfo, this.cacheManager);

    const oldVersion = this.cacheManager.getVersion();
    this.cacheManager.setVersion(versionInfo.version);

    if (endstoneVersion !== undefined) {
      writeEndstoneVersion(serverFolder, endstoneVersion);
      console.log(formatInfo(`Updated ${ENDSTONE_VERSION_FILE} for Endstone: ${endstoneVersion}`));
    }

    console.log('');
    console.log(
      formatSuccess(
        `Successfully ${reason}: ${pc.dim(oldVersion)} → ${pc.bold(versionInfo.version)}${
          versionInfo.isPreview ? pc.yellow(' (preview)') : ''
        }`,
      ),
    );
  }

  /**
   * 今より古いバージョンを入れるときに確認する。入れてよければ true を返す。
   * 新しいバージョンで開いたワールドは、古い BDS では開けないことがある
   */
  async checkDowngrade(version: string): Promise<boolean> {
    const current = this.cacheManager.getVersion();
    // 初回などで今のバージョンがわからないときは確認しない
    if (!current || current === '0.0.0' || !validate(current) || !validate(version)) return true;
    if (!compare(version, current, '<')) return true;

    const message = `${version} is older than the installed version ${current}. Worlds opened with a newer version may not open with an older one.`;
    if (this.options.allowDowngrade) {
      console.log(formatWarning(message));
      return true;
    }
    if (this.options.yes) {
      throw new Error(`${message}\nAdd --allow-downgrade to install it anyway.`);
    }

    console.log('');
    console.log(formatWarning(message));
    return await askDowngrade();
  }

  async checkLicense(): Promise<void> {
    this.init();
    if (this.cacheManager.getLicense()) return;

    if (this.options.yes) {
      printLicenseTerms();
      console.log(formatInfo('Agreed to the EULA and Privacy Statement by --yes'));
      this.cacheManager.setLicense(true);
      return;
    }

    const result = await askLicense();
    if (!result)
      throw new Error('\nYou must agree to the EULA and Privacy Statement to use the server');
    this.cacheManager.setLicense(true);
  }

  async fetchBuildInfo(): Promise<ServerBuildInfo> {
    const url = getVersionsUrl();
    let res: Response;
    try {
      res = await fetch(url);
    } catch (e) {
      throw new Error(`Failed to fetch version information: ${describeFetchError(e)}\n${url}`, {
        cause: e,
      });
    }

    if (!res.ok) {
      throw new Error(`Failed to fetch version information: ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as ServerBuildInfo;
  }
}

export async function runUpdater(options: UpdaterOptions): Promise<number> {
  const resolvedCwd = path.resolve(options.cwd);

  console.log(pc.bold(pc.cyan('🚀 Bedrock Server Updater')));
  console.log('');

  if (!fs.existsSync(resolvedCwd)) {
    console.error(formatError(`Directory does not exist: ${resolvedCwd}`));
    return 1;
  }

  const updater = new ServerUpdater(resolvedCwd, options);
  try {
    await updater.run();
    console.log('');
    console.log(pc.green('🎉 All done!'));
    return 0;
  } catch (err: any) {
    if (err.name === 'ExitPromptError') {
      process.exit(0);
    }

    console.error('');
    console.error(formatError(err.message));
    if (options.debug) {
      console.error(pc.dim('\nStack trace:'));
      console.error(pc.dim(err.stack));
    }
    return 1;
  }
}
