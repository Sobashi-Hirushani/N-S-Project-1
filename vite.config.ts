import { defineConfig } from 'vite';
import tailwind from '@tailwindcss/vite';
import { brand } from './src/brand.ts';
import { appearanceKey } from './src/theme.ts';

const apiTarget = process.env.WORKSPACE_API_URL ?? 'http://127.0.0.1:3001';

export default defineConfig({
  base: './',
  server: { host: '0.0.0.0', port: 3000, allowedHosts: true, proxy: { '/api': apiTarget } },
  preview: { proxy: { '/api': apiTarget } },
  plugins: [
    tailwind(),
    {
      name: 'workspace-appearance',
      transformIndexHtml: {
        order: 'pre',
        handler() {
          const colors = Object.entries(brand.palette).flatMap(([scheme, palette]) =>
            Object.entries(palette).map(([key, value]) => {
              const token = key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
              if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) {
                throw new Error(`Invalid brand color for ${scheme} ${token}`);
              }
              return `--brand-${scheme}-${token}:${value};`;
            }),
          );
          return [
            {
              tag: 'script',
              injectTo: 'head-prepend',
              children: `try {
  const choice = localStorage.getItem(${JSON.stringify(appearanceKey)});
  if (choice === 'light' || choice === 'dark') document.documentElement.dataset.theme = choice;
} catch { /* System appearance remains active. */ }`,
            },
            {
              tag: 'style',
              injectTo: 'head',
              children: `:root { ${colors.join(' ')} }`,
            },
          ];
        },
      },
    },
  ],
});
