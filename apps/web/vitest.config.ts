import { fileURLToPath } from 'node:url';
import { storybookTests } from './scripts/storybook-tests.ts';

const start = fileURLToPath(new URL('./.storybook/react-start.ts', import.meta.url));
export default storybookTests(new URL('./.storybook', import.meta.url), {
  'cloudflare:workers': fileURLToPath(new URL('./.storybook/cloudflare-workers.ts', import.meta.url)),
  '@tanstack/react-start/server': start,
  '@tanstack/react-start': start,
});
