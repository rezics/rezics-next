import { fileURLToPath } from 'node:url';

const start = fileURLToPath(new URL('../../../scripts/storybook/react-start.ts', import.meta.url));

export const accountAliases = {
  'cloudflare:workers': fileURLToPath(new URL('./cloudflare-workers.ts', import.meta.url)),
  '@tanstack/react-start/server': start,
  '@tanstack/react-start': start,
};
