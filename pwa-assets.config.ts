import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Generates the PNG icons the web manifest and iOS need from public/favicon.svg: `npm run icons`.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#312e2b' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#312e2b' } },
  },
  images: ['public/favicon.svg'],
});
