import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 相対パスで出力：GitHub Pages のサブフォルダ・Claude のページ・将来のアプリ化（Capacitor）でも同じ成果物が動く
  base: './',
  // 3D（Three.js）は HD-2D を開いた時だけ読み込む別ファイルになるため、大きさの警告基準を上げる
  build: { outDir: 'dist', assetsInlineLimit: 0, sourcemap: true, chunkSizeWarningLimit: 900 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
