// バージョンは package.json では 0.0.0 のまま管理し、
// リリース時に CI (release-updater.yml) でタグから設定する
await Bun.build({
  entrypoints: ['src/main.ts'],
  outdir: 'dist',
  target: 'node',
  format: 'esm',
  packages: 'external',
});

console.log('Build completed.');
