import type { CodeSplittingOptions } from '@tanstack/router-plugin';

// The Web client and published page stories share the route tree. Load each part with its route.
export const browserRouteGroups: NonNullable<CodeSplittingOptions['defaultBehavior']> = [
  ['loader'],
  ['component'],
  ['pendingComponent'],
  ['errorComponent'],
  ['notFoundComponent'],
];

// Cloudflare redirects non-canonical asset paths, including chunks named after the @handle routes.
export const browserChunkName = (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, '_');
