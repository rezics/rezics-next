export type ZoneCollectionPublicView = Omit<import('./collection-port.ts').ZoneCollectionProjection, 'allowedVisibilityActions'> & { readonly id: string; };
