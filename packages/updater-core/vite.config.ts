import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: 'src/index.ts',
    dts: true,
    // package.json の main/types (.js/.d.ts) に合わせる
    fixedExtension: false,
  },
});
