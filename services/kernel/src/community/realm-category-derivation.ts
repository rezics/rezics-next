import { derivedId } from '../route/route.ts';
import type { RealmCategory } from './realm-categories.ts';

export function categoryId(realmId: string, key: RealmCategory, route: number) {
  return derivedId(realmId, `realm-category:${key}`, route);
}
