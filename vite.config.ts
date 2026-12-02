import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 相対パスで出力：GitHub Pages のサブフォルダ・Claude のページ・将来のアプリ化（Capacitor）でも同じ成果物が動く
  base: './',
  build: { outDir: 'dist', assetsInlineLimit: 0, sourcemap: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
