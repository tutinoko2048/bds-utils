import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: 'src/main.ts',
    // package.json の bin (dist/main.js) に合わせる
    fixedExtension: false,
  },
});
