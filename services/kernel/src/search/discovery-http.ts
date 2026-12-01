/** Stable compatibility exports; response families live under http/discovery. */
export {
  DiscoveryPageSchema,
  DiscoveryKindDirectorySchema,
  admitDiscoveryHit,
  admitDiscoveryPage,
  discoveryHttpPage,
} from './http/discovery/page.ts';
export type { DiscoveryHttpPage, DiscoveryKindDirectoryHttpPage } from './http/discovery/page.ts';
