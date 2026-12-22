import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  // 页面链接统一带斜线，动态清单和 Atom 使用原文件名
  trailingSlash: 'ignore',
  devToolbar: { enabled: false },
});
