import pc from 'picocolors';

const MAX_NAME_LENGTH = 35;

/**
 * 表示用に相対パスをフォルダ部分 (末尾の区切り文字込み) とファイル名に分ける。
 * max を超えるときはファイル名は切らず、中間のフォルダ名から `...` にまとめていく。
 * 例: `a/b/c/d/file.json` → `a/.../d/file.json` → `a/.../file.json` → `.../file.json`
 */
export function shortenPath(
  relPath: string,
  max: number = MAX_NAME_LENGTH,
): { dir: string; file: string } {
  const sepIndex = Math.max(relPath.lastIndexOf('/'), relPath.lastIndexOf('\\'));
  const dir = relPath.slice(0, sepIndex + 1);
  const file = relPath.slice(sepIndex + 1);
  if (!dir || dir.length + file.length <= max) return { dir, file };

  // 区切り文字ごとに保持して、Windows の \ と設定の / が混ざっても元の表記で出す
  const folders: { name: string; sep: string }[] = [];
  const re = /([^\\/]*)([\\/])/g;
  for (let m; (m = re.exec(dir));) folders.push({ name: m[1], sep: m[2] });

  const join = (list: typeof folders) => list.map((f) => f.name + f.sep).join('');
  const first = folders[0];
  // 先頭と末尾 tail 個を残し、間を ... にする (最低 1 つは省略する)
  for (let tail = folders.length - 2; tail >= 0; tail--) {
    const dropped = folders[folders.length - tail - 1];
    const candidate =
      join([first]) + '...' + dropped.sep + join(folders.slice(folders.length - tail));
    if (candidate.length + file.length <= max) return { dir: candidate, file };
  }
  return { dir: '...' + folders[folders.length - 1].sep, file };
}

interface TrackedItem {
  status: 'pending' | 'processing' | 'completed' | 'error';
  type: 'REPLACE' | 'KEEP' | 'MERGE';
  message?: string;
}

export class FileProgressTracker {
  private items: Map<string, TrackedItem> = new Map();
  private displayLines: number = 0;
  private animationFrame: number = 0;
  private animationTimer?: NodeJS.Timeout;
  /**
   * 端末でなければ (パイプや CI のログなど) 描き直しができないので、
   * 項目が終わるたびに 1 行ずつ出す
   */
  private readonly interactive: boolean;

  constructor(interactive: boolean = process.stdout.isTTY === true) {
    this.interactive = interactive;
    if (!interactive) return;

    // アニメーションタイマーを開始
    this.animationTimer = setInterval(() => {
      this.animationFrame = (this.animationFrame + 1) % 4;
      const hasProcessing = Array.from(this.items.values()).some(
        (item) => item.status === 'processing',
      );
      if (hasProcessing) {
        this.updateDisplay();
      }
    }, 200);
  }

  addItem(name: string, type: 'REPLACE' | 'KEEP' | 'MERGE'): void {
    this.items.set(name, { status: 'pending', type });
    this.updateDisplay();
  }

  startProcessing(name: string): void {
    const item = this.items.get(name);
    if (item) {
      item.status = 'processing';
      this.updateDisplay();
    }
  }

  completeItem(name: string): void {
    const item = this.items.get(name);
    if (item) {
      item.status = 'completed';
      this.updateDisplay(name);
    }
  }

  errorItem(name: string, error: string): void {
    const item = this.items.get(name);
    if (item) {
      item.status = 'error';
      item.message = error;
      this.updateDisplay(name);
    }
  }

  private updateDisplay(name?: string): void {
    if (!this.interactive) {
      const item = name === undefined ? undefined : this.items.get(name);
      if (item && (item.status === 'completed' || item.status === 'error')) {
        console.log(this.formatLine(name!, item));
      }
      return;
    }

    // Clear previous lines
    if (this.displayLines > 0) {
      process.stdout.write('\x1b[' + this.displayLines + 'A'); // Move cursor up
      process.stdout.write('\x1b[0J'); // Clear from cursor to end of screen
    }

    const lines: string[] = [];
    // アルファベット順にソートしてから表示
    const sortedItems = Array.from(this.items.entries()).sort(([nameA], [nameB]) =>
      nameA.toLowerCase().localeCompare(nameB.toLowerCase()),
    );

    for (const [name, item] of sortedItems) {
      lines.push(this.formatLine(name, item));
    }

    this.displayLines = lines.length;
    if (lines.length > 0) {
      console.log(lines.join('\n'));
    }
  }

  private formatLine(name: string, item: TrackedItem): string {
    const statusIcon = this.getStatusIcon(item.status);
    const typeTag = this.getTypeTag(item.type);
    const nameColor = this.getNameColor(item.status, item.type);
    const { dir, file } = shortenPath(name);
    const displayName = (dir ? pc.dim(dir) : '') + nameColor(file);
    return `  ${statusIcon}  ${typeTag} ${displayName}${item.message ? pc.red(` - ${item.message}`) : ''}`;
  }

  private getStatusIcon(status: string): string {
    switch (status) {
      case 'pending':
        return pc.gray('⚬');
      case 'processing': {
        const spinners = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
        return pc.cyan(spinners[this.animationFrame % spinners.length]);
      }
      case 'completed':
        return pc.green('✓');
      case 'error':
        return pc.red('✗');
      default:
        return '?';
    }
  }

  private getTypeTag(type: 'REPLACE' | 'KEEP' | 'MERGE'): string {
    switch (type) {
      case 'REPLACE':
        return pc.inverse(pc.gray(' REPLACE '));
      case 'KEEP':
        return pc.inverse(pc.blue('  KEEP   '));
      case 'MERGE':
        return pc.inverse(pc.yellow('  MERGE  '));
      default:
        return pc.inverse(pc.white('   ???   '));
    }
  }

  private getNameColor(
    status: string,
    type: 'REPLACE' | 'KEEP' | 'MERGE',
  ): (text: string) => string {
    if (status === 'error') return pc.red;
    if (status === 'completed') return pc.green;
    if (status === 'processing') return pc.cyan;

    // pending状態の場合、タイプに応じた色を適用
    switch (type) {
      case 'REPLACE':
        return pc.gray;
      case 'KEEP':
        return pc.blue;
      case 'MERGE':
        return pc.yellow;
      default:
        return pc.dim;
    }
  }

  finish(): void {
    // アニメーションタイマーを停止
    if (this.animationTimer) {
      clearInterval(this.animationTimer);
    }
    // 最終状態を表示
    this.updateDisplay();
    console.log('');
  }
}
