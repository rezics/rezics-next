import type { PublishingAs, PublishingGrant, PublishingGrantInput } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { routedId } from '../identity-lookup';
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

export function destinationId(text: string, kind: 'realm' | 'thread', origin: string): string | null {
  const value = text.trim();
  if (routedId(value)) return value;
  if (value.length > 2048 || !/^(?:\/|https?:\/\/)/i.test(value)) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.username || url.password) return null;
    const route =
      kind === 'thread'
        ? /^\/(?:[a-zA-Z-]+\/)?threads\/([^/]+)(?:\/[^/]+)?\/?$/
        : /^\/(?:[a-zA-Z-]+\/)?realms\/([^/]+)\/?$/;
    const id = route.exec(url.pathname)?.[1];
    return routedId(id) ? id : null;
  } catch {
    return null;
  }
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
