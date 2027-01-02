import { getBlogLinks } from '../../blog/bridge/links';
import { isLocale } from '../../paraglide/runtime.js';
import { realmHomePath } from '../../community/realm-destination';
import * as v from 'valibot';
import { subjectHref, subjectUrlForView } from '../../subject/subject-href';
import type { MineFollow } from '../mine-following';
import type { SelectedRealm } from './realm-reader';

const categoryKey = v.picklist(['characters', 'works', 'concepts']);
export type FollowingDestination =
  | { kind: 'subject' | 'collection' | 'realm' | 'zone' | 'page'; href: string }
  | { kind: 'realm_category'; category: v.InferOutput<typeof categoryKey>; href: string };
const uuid = v.pipe(v.string(), v.uuid());
// The address reader accepts one nonempty path parameter, at most 128 characters.
const address = v.pipe(v.string(), v.minLength(1), v.maxLength(128));

/** Summary identity is not a native destination operand. */
export function suppliedDestination(follow: MineFollow, title: string, locale: string): FollowingDestination | null {
  if (!follow.target) return null;
  if (follow.targetType === 'subject')
    return {
      kind: 'subject',
      href: subjectHref({ id: follow.target.id, label: follow.target.accountKind ? '' : title }, locale).href,
    };
  if (follow.targetType === 'collection')
    return {
      kind: 'collection',
      href: `/${encodeURIComponent(locale)}/collections/${encodeURIComponent(follow.target.id)}`,
    };
  if (follow.target.id !== follow.targetId) return null;
  const supplied = follow.destination;
  if (!supplied || supplied.kind === 'unavailable') return null;
  if (follow.targetType === 'page')
    return follow.target.type === 'page' &&
      supplied.kind === 'page' &&
      supplied.pageId === follow.targetId &&
      v.is(uuid, supplied.pageId) &&
      isLocale(locale)
      ? { kind: 'page', href: getBlogLinks(locale).page(supplied.pageId) }
      : null;
  if (follow.targetType === 'zone')
    return supplied.kind === 'zone' && supplied.zoneId === follow.targetId
      ? { kind: 'zone', href: `/${encodeURIComponent(locale)}/zones/${encodeURIComponent(supplied.zoneId)}` }
      : null;
  if (follow.targetType === 'realm_category') {
    if (
      follow.target.type !== 'realm_category' ||
      supplied.kind !== 'realm_category' ||
      !v.is(categoryKey, supplied.category) ||
      !v.is(uuid, follow.targetId) ||
      supplied.realmId === follow.targetId ||
      !v.is(uuid, supplied.realmId)
    )
      return null;
    const path = `/${encodeURIComponent(locale)}/realms/${encodeURIComponent(supplied.realmId)}`;
    return {
      kind: 'realm_category',
      category: supplied.category,
      href: `${path}?node=${supplied.category}#realm-${supplied.category}-heading`,
    };
  }
  if (
    supplied.kind !== 'realm' ||
    supplied.realmId !== follow.targetId ||
    !v.is(uuid, supplied.realmId) ||
    (supplied.address !== null && !v.is(address, supplied.address))
  )
    return null;
  return { kind: 'realm', href: `/${encodeURIComponent(locale)}${realmHomePath(supplied.realmId, supplied.address)}` };
}

/** The inspection reuses a disclosed entry address. Account attribution supplies no editorial target. */
export function followedEntryLinks(follow: MineFollow, destination: FollowingDestination | null) {
  if (
    destination?.kind !== 'subject' ||
    follow.state !== 'following' ||
    follow.targetType !== 'subject' ||
    !follow.target ||
    follow.target.accountKind ||
    follow.target.id !== follow.targetId ||
    !v.is(uuid, follow.targetId)
  )
    return null;
  return {
    history: subjectUrlForView(destination, 'changes'),
    discussion: subjectUrlForView(destination, 'discussion'),
    sources: subjectUrlForView(destination, 'sources'),
    proposals: subjectUrlForView(destination, 'details') + '#candidate-review',
  };
}

/** A selected native read confirms the FULL page's supplied destination before inspection uses it. */
export function currentRealmDestination(
  follow: MineFollow,
  current: SelectedRealm,
  locale: string,
): FollowingDestination | null {
  const destination = suppliedDestination(follow, '', locale);
  return destination &&
    follow.destination?.kind === 'realm' &&
    current.realmId === follow.targetId &&
    current.realmId === follow.destination.realmId &&
    current.address === follow.destination.address
    ? destination
    : null;
}

/** Realm membership actions stay with their existing Realm page owner and use only its native Realm operand. */
export function suppliedRealmMembershipHref(follow: MineFollow, current: SelectedRealm, locale: string): string | null {
  const actions = follow.actions;
  if (
    !follow.target ||
    follow.targetType !== 'realm' ||
    !currentRealmDestination(follow, current, locale) ||
    !actions ||
    actions.status !== 'available' ||
    actions.resourceType !== 'community.realm' ||
    !v.is(uuid, actions.resourceId) ||
    actions.resourceId !== current.realmId
  )
    return null;
  const admitted = actions.viewerActions.some(
    ({ action, operations }) =>
      action === 'realm:join' && (operations.includes('realm.join') || operations.includes('realm.leave')),
  );
  return admitted ? `/${encodeURIComponent(locale)}/realms/${encodeURIComponent(actions.resourceId)}` : null;
}
