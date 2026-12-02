import { routeOf } from '../route/contract.ts';

export type GeoNoticeContext = Readonly<{
  subscriptionId: string;
  subscriptionRevision: number;
  transition: 'entered' | 'left' | 'published';
  targetId: string;
  targetKind: 'place' | 'activity';
  versionId: string;
}>;

function routedId(value: unknown): value is string {
  return typeof value === 'string' && routeOf(value) !== null;
}

/** Ignore malformed or unexpectedly expanded context on disclosure. */
export function isGeoNoticeContext(value: unknown): value is GeoNoticeContext {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || Object.keys(value).length !== 6)
    return false;
  const context = value as Record<string, unknown>;
  return (
    ['subscriptionId', 'subscriptionRevision', 'transition', 'targetId', 'targetKind', 'versionId'].every((key) =>
      Object.hasOwn(context, key),
    ) &&
    routedId(context.subscriptionId) &&
    typeof context.subscriptionRevision === 'number' &&
    Number.isSafeInteger(context.subscriptionRevision) &&
    context.subscriptionRevision > 0 &&
    routedId(context.targetId) &&
    routedId(context.versionId) &&
    ((context.targetKind === 'place' && (context.transition === 'entered' || context.transition === 'left')) ||
      (context.targetKind === 'activity' && context.transition === 'published'))
  );
}
