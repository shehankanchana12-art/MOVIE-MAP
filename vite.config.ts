import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Preview hosts are supplied per-VM by the environment. Vite reads
 * __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS itself in recent versions, but we also
 * forward the value into `server.allowedHosts` so the dev server accepts the
 * exact preview hostname without loosening host checks.
 */
const extraHosts = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

/**
 * GitHub Pages serves project sites from /<repo>/, so production builds in
 * Actions use the repository name as the base path. Local dev stays at /.
 */
const repoName = (process.env.GITHUB_REPOSITORY ?? '').split('/')[1];
const base = process.env.GITHUB_PAGES === 'true' && repoName ? `/${repoName}/` : '/';

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: extraHosts.length > 0 ? extraHosts : undefined,
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
