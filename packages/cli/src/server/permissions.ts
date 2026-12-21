import * as fs from 'node:fs';
import * as path from 'node:path';
import * as jsonc from 'jsonc-parser';
import { tryReadFileSync } from '../util';

interface PermissionsJson {
  allowed_modules?: string[];
}

/** config/default/permissions.json。ファイルがなければ allowed_modules は空として扱う */
export class Permissions {
  public readonly filePath: string;
  public readonly allowedModules: string[];
  private readonly content: string | undefined;

  constructor(serverPath: string) {
    this.filePath = path.join(serverPath, 'config', 'default', 'permissions.json');
    this.content = tryReadFileSync(this.filePath);
    const json: PermissionsJson = this.content ? (jsonc.parse(this.content) ?? {}) : {};
    this.allowedModules = json.allowed_modules ?? [];
  }

  /** Rewrite only "allowed_modules", keeping the comments and formatting of the rest of the file */
  saveAllowedModules(allowed_modules: string[]): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, this.updateAllowedModules(allowed_modules));
  }

  private updateAllowedModules(allowed_modules: string[]): string {
    const content = this.content;
    if (!content?.trim()) return `${JSON.stringify({ allowed_modules }, null, 2)}\n`;

    const edits = jsonc.modify(content, ['allowed_modules'], allowed_modules, {
      formattingOptions: {
        insertSpaces: true,
        tabSize: 2,
        eol: content.includes('\r\n') ? '\r\n' : '\n',
      },
    });
    return jsonc.applyEdits(content, edits);
  }
}
