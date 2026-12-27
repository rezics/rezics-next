import { tanStackRouterCodeSplitter } from '@tanstack/router-plugin/vite';
import { browserRouteGroups } from '../scripts/browser-chunks.ts';
import { generateRoutes } from './route-generation.ts';

export async function browserRoutes(app: string, splitRoutes: boolean) {
  // Start uses this public client-route transform to remove native HTTP handlers and their imports.
  // A published page story shares the entire route tree. Load the visited route's code on demand.
  return tanStackRouterCodeSplitter(
    {
      target: 'react',
      codeSplittingOptions: {
        deleteNodes: ['ssr', 'server', 'headers'],
        defaultBehavior: splitRoutes ? browserRouteGroups : [],
        addHmr: false,
      },
      plugin: { vite: { environmentName: 'client' } },
    },
    { routesByFile: await generateRoutes(app) },
  );
}
