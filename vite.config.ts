import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'strip-gh-pages-redirect-on-build',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace(/<script id="gh-pages-redirect">[\s\S]*?<\/script>\s*/g, '');
      },
    },
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
});
