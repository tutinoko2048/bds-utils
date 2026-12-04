import { defineConfig } from 'vite-plus';

// バージョンは package.json では 0.0.0 のまま管理し、
// リリース時に CI (release-updater.yml) でタグから設定する
export default defineConfig({
  pack: {
    entry: 'src/main.ts',
    // package.json の bin (dist/main.js) に合わせる
    fixedExtension: false,
  },
});
