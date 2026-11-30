import { lazyRouteComponent } from '@tanstack/react-router';

export const HomeCatalogue = lazyRouteComponent(() => import('./home-catalogue'), 'HomeCatalogue');
