import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import { toEndstoneVersion } from '../src/endstone';
import {
  createServerDir,
  exists,
  readText,
  removeTempDirs,
  runQuietly,
  serverFiles,
  startFakeServer,
  type FakeServer,
} from './helpers';

describe('toEndstoneVersion', () => {
  it.each([
    [{ version: '1.26.65.1' }, '26.65'],
    [{ version: '1.26.0.2' }, '26.0'],
    [{ version: '1.21.130.4' }, '1.21.130'],
    [{ version: '1.27.0.22', isPreview: true }, '27.0-preview.22'],
    [{ version: '1.21.90.28', isPreview: true }, '1.21.90-preview.28'],
  ])('converts %o to %s', (version, expected) => {
    expect(toEndstoneVersion(version)).toBe(expected);
  });

  it('throws for a version that is not in the form of 1.x.y.z', () => {
    expect(() => toEndstoneVersion({ version: '2.0.0' })).toThrow('Cannot convert 2.0.0');
  });
});

const OLD = '1.26.65.1';
const NEW = '1.26.66.1';
const PREVIEW = '1.27.0.22';
// Endstone の書き方に直せないバージョン
const UNKNOWN_FORMAT = '2.0.0';

let server: FakeServer;

beforeAll(async () => {
  server = await startFakeServer({
    versions: {
      stable: NEW,
      preview: PREVIEW,
      versions: [OLD, NEW, UNKNOWN_FORMAT],
      preview_versions: [PREVIEW],
    },
    builds: {
      [NEW]: serverFiles(NEW),
      [PREVIEW]: serverFiles(PREVIEW),
      [UNKNOWN_FORMAT]: serverFiles(UNKNOWN_FORMAT),
    },
  });
});

afterAll(async () => {
  await server.close();
});

beforeEach(() => {
  server.requests.length = 0;
  server.stubEnv();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await removeTempDirs();
});

describe('version.txt for Endstone', () => {
  it('does not create version.txt in a folder without Endstone', async () => {
    const cwd = await createServerDir({ version: OLD, files: serverFiles(OLD) });

    const { code } = await runQuietly({ cwd, target: NEW, yes: true });

    expect(code).toBe(0);
    expect(await exists(cwd, 'version.txt')).toBe(false);
  });

  it('updates an existing version.txt without a trailing newline', async () => {
    const cwd = await createServerDir({
      version: OLD,
      files: serverFiles(OLD, { 'version.txt': '26.65' }),
    });

    const { code, output } = await runQuietly({ cwd, target: NEW, yes: true });

    expect(code).toBe(0);
    expect(await readText(cwd, 'version.txt')).toBe('26.66');
    expect(output).toContain('Updated version.txt for Endstone: 26.66');
  });

  it('creates version.txt when only endstone.toml exists', async () => {
    const cwd = await createServerDir({
      version: OLD,
      files: serverFiles(OLD, { 'endstone.toml': '[settings]\n' }),
    });

    const { code } = await runQuietly({ cwd, target: NEW, yes: true });

    expect(code).toBe(0);
    expect(await readText(cwd, 'version.txt')).toBe('26.66');
  });

  it('writes a preview version with -preview', async () => {
    const cwd = await createServerDir({
      version: OLD,
      files: serverFiles(OLD, { 'version.txt': '26.65' }),
    });

    const { code } = await runQuietly({ cwd, target: 'preview', yes: true });

    expect(code).toBe(0);
    expect(await readText(cwd, 'version.txt')).toBe('27.0-preview.22');
  });

  it('stops before installing when the version cannot be converted', async () => {
    const cwd = await createServerDir({
      version: OLD,
      files: serverFiles(OLD, { 'version.txt': '26.65' }),
    });

    const { code, output } = await runQuietly({ cwd, target: UNKNOWN_FORMAT, yes: true });

    expect(code).toBe(1);
    expect(output).toContain('Cannot convert 2.0.0');
    expect(server.requests.filter((url) => url.endsWith('.zip'))).toEqual([]);
    expect(await readText(cwd, 'version.txt')).toBe('26.65');
    expect(await readText(cwd, 'release-notes.txt')).toBe(`release notes ${OLD}`);
  });
});
