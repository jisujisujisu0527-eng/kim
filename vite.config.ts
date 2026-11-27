import { defineConfig } from 'vite';

// GitHub Pages 프로젝트 사이트(murim-autobattler)에서도 그대로 동작하도록
// 상대 경로 base를 쓴다. 클라이언트 라우팅이 없으므로 './'로 충분하다.
export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
