import { defineConfig } from 'vite-plus';

// バージョンは package.json では 0.0.0 のまま管理し、
// リリース時に CI (release-updater.yml) でタグから設定する
export default defineConfig({
  pack: {
    deps: {
      // tsdown <0.23 compatibility: resolve external dependency subpaths.
      // Remove to preserve subpath imports as written (the new default).
      // https://tsdown.dev/options/dependencies#deps-resolvedepsubpath
      resolveDepSubpath: true,
    },
    entry: 'src/main.ts',
    // package.json の bin (dist/main.js) に合わせる
    fixedExtension: false,
  },
});
