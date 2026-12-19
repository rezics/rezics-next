import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import { RealmInputError } from './contract/index.ts';

// App IDs are independent public directory keys. They have no Kernel route.
const appId = t.String({
  format: 'uuid',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
export const RealmAppIdsSchema = t.Array(appId, { maxItems: 4, uniqueItems: true });
const validator = Compile(RealmAppIdsSchema);

export function realmAppIds(value: unknown, invalid: new () => Error = RealmInputError): string[] {
  if (!validator.Check(value)) throw new invalid();
  return [...value];
}
