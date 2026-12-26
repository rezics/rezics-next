import type { PublishingAs, PublishingGrant, PublishingGrantInput } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { accountSelector, routedId } from '../identity-lookup';
import { siteLink } from '../../threads/post-link';
import type { Identity } from '../management/data';

export type Publisher = Identity & {
  automated: boolean;
  operatorId: string | null;
  verifiedAs?: string;
  software?: { id: string; label: string; verified: boolean };
};
export type Destination = { kind: 'global' } | { kind: 'realm' | 'thread'; id: string };
export type Place = { placeId: string; realm?: string; threadId?: string; title?: string };
export type GrantReview = {
  account: Publisher;
  operator?: Publisher;
  place: Place;
};
export type GrantPage = { grants: PublishingGrant[]; identities: Publisher[]; next: string | null };
export type Invitation = { grant: PublishingGrant; author: Publisher; place: Place };
export type Request =
  | { op: 'list'; after?: string }
  | { op: 'review'; target: string; destination: Destination }
  | { op: 'open'; reference: PublishingAs }
  | { op: 'grant'; input: PublishingGrantInput; key: string }
  | { op: 'revoke'; grantId: string; key: string };
export type Response =
  | { state: 'page'; page: GrantPage }
  | { state: 'review'; review: GrantReview }
  | { state: 'invitation'; invitation: Invitation }
  | { state: 'created'; grant: PublishingGrant }
  | { state: 'revoked' | 'refused' | 'missing' | 'destination' | 'unavailable' | 'uncertain' };

export const referenceText = ({ accountId, grantId }: PublishingAs) => accountId + '.' + grantId;

export function parseReference(text: string): PublishingAs | null {
  const [accountId, grantId, ...rest] = text.trim().split('.');
  return !rest.length && routedId(accountId) && routedId(grantId) ? { accountId, grantId } : null;
}

/** An explicitly supplied author must never be dropped on the way to a personal write. */
export function publicationAuthor(input: object): { publishingAs?: PublishingAs } {
  if (!('publishingAs' in input)) return {};
  const value = input.publishingAs;
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).length !== 2 ||
    !('accountId' in value) ||
    !('grantId' in value) ||
    !routedId(value.accountId) ||
    !routedId(value.grantId)
  )
    throw new Error('Invalid publishing reference');
  return { publishingAs: { accountId: value.accountId, grantId: value.grantId } };
}

/** Resolve a profile locally. Only the handle or explicit account ID goes to the authenticated reviewer. */
export function publishingRecipient(input: string, origin: string): string | null {
  const value = input.trim();
  if (value.length > 2048) return null;
  const direct = accountSelector(value);
  if (direct) return 'ids' in direct ? direct.ids : '@' + direct.handle;
  const profile = siteLink(value, origin);
  const handle = profile?.parts[0];
  if (!profile || profile.parts.length !== 1 || !handle?.startsWith('@')) return null;
  const parsed = accountSelector(handle);
  return parsed && 'handle' in parsed ? '@' + parsed.handle : null;
}

export function destinationId(text: string, kind: 'realm' | 'thread', origin: string): string | null {
  const value = text.trim();
  if (routedId(value)) return value;
  if (value.length > 2048) return null;
  const link = siteLink(value, origin);
  // Grants are scoped to this site's discussion or Realm, never an individual Post in a shared link.
  if (!link || new URL(value, origin).origin !== origin) return null;
  const [resource, id] = link.parts;
  if (resource !== (kind === 'thread' ? 'threads' : 'realms')) return null;
  if (link.parts.length > (kind === 'thread' ? 3 : 2)) return null;
  return routedId(id) ? id : null;
}

export function forPublication(grant: PublishingGrant, placeId: string, threadId?: string) {
  return (
    grant.status === 'active' &&
    grant.placeId === placeId &&
    (!grant.threadId || grant.threadId === threadId) &&
    grant.actions.includes(threadId ? 'post:create' : 'thread:create')
  );
}

export function destinationForGrant(grant: PublishingGrant): Destination {
  return grant.threadId
    ? { kind: 'thread', id: grant.threadId }
    : grant.placeId === PAGE_GLOBAL_CONTEXT
      ? { kind: 'global' }
      : { kind: 'realm', id: grant.placeId };
}
