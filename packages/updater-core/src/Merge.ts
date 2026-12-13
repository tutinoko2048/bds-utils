import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as jsonc from 'jsonc-parser';

export interface MergeInfo {
  onFile?: (newPath: string, serverFolder: string) => Promise<string>;
  //onDirectory?: (path: string) => Promise<boolean>;
}

/**
 * 利用者の今のファイルを読む。ないときだけ undefined を返す。
 * ロックや権限で読めないときは投げる。「ない」と同じに扱うと、新しいバージョンの既定値で上書きしてしまう
 */
async function readOldFile(file: string): Promise<string | undefined> {
  try {
    return await fs.readFile(file, 'utf-8');
  } catch (e: any) {
    if (e?.code === 'ENOENT') return undefined;
    throw e;
  }
}

export const serverPropertiesMerger: MergeInfo = {
  async onFile(newPath, serverFolder) {
    const newPropertiesFile = await fs.readFile(newPath, 'utf-8');
    let oldPropertiesFile = await readOldFile(path.join(serverFolder, 'server.properties'));
    if (!oldPropertiesFile) return newPropertiesFile;

    const newProperties = ServerProperties.parse(newPropertiesFile);
    const oldProperties = ServerProperties.parse(oldPropertiesFile);

    for (const [key, value] of Object.entries(newProperties)) {
      if (key in oldProperties) continue;
      oldPropertiesFile += `\n${key}=${value}\n`; // add missing properties
    }

    return oldPropertiesFile;
  },
};

namespace ServerProperties {
  export function parse(str: string) {
    const properties: Record<string, string> = {};
    for (const line of str.split('\n')) {
      const result = line.match(/^\s*(?!#)(?<key>[^=]+)=(?<value>[^#]*)/);
      if (!result?.groups) continue;
      const { key, value } = result.groups;
      if (!key) continue;
      properties[key.trim()] = value.trim();
    }
    return properties;
  }
}

type PermissionsJson = {
  allowed_modules: string[];
};

const PERMISSIONS_FILE = 'config/default/permissions.json';
// 進捗表示の 1 行に出るので、改行を入れない
const PERMISSIONS_HINT = 'Fix the file, or delete it to use the one from the new version.';

/** 利用者が書き換えているかもしれない今のファイルを読む。読めないときは直し方がわかる形で止める */
function parseOldPermissions(text: string): PermissionsJson {
  const errors: jsonc.ParseError[] = [];
  const data: unknown = jsonc.parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) {
    const { error, offset } = errors[0]!;
    throw new Error(
      `Failed to parse ${PERMISSIONS_FILE}: ${jsonc.printParseErrorCode(error)} at offset ${offset}. ${PERMISSIONS_HINT}`,
    );
  }

  const modules = (data as Partial<PermissionsJson> | null)?.allowed_modules;
  if (!Array.isArray(modules) || modules.some((item) => typeof item !== 'string')) {
    throw new Error(
      `"allowed_modules" in ${PERMISSIONS_FILE} must be an array of module names. ${PERMISSIONS_HINT}`,
    );
  }
  return { allowed_modules: modules };
}

export const permissionsJsonMerger: MergeInfo = {
  async onFile(newPath, serverFolder) {
    const newPermissionsFile = await fs.readFile(newPath, 'utf-8');
    const oldPermissionsFile = await readOldFile(path.join(serverFolder, PERMISSIONS_FILE));
    if (!oldPermissionsFile) return newPermissionsFile;
    const newPermissions: PermissionsJson = jsonc.parse(newPermissionsFile);
    const oldPermissions = parseOldPermissions(oldPermissionsFile);
    const allowed_modules = [
      ...new Set([...oldPermissions.allowed_modules, ...newPermissions.allowed_modules]),
    ];
    return JSON.stringify({ allowed_modules }, null, 2);
  },
};
