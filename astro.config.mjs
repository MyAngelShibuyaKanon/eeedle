// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';
import preact from '@astrojs/preact';

const isDev = process.env.NODE_ENV === "development";

export default defineConfig({
  adapter: isDev ? undefined : cloudflare(),
  session: false,
  vite: {
    plugins: [tailwindcss()]
  },
  integrations: [preact()],
});
