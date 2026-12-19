import type { RouteModule } from './fake-modules';

export const modules = import.meta.glob<RouteModule>('./fake/*.ts', { eager: true });
