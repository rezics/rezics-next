import type { AuthoritativeTime } from '../command/command.ts';
import { routeOf } from '../route/route.ts';

/** A Post benefit names the stable Post/action; Content still selects each revision. */
export type ContentPostBenefit = Readonly<{
  kind: 'content-post';
  resourceType: 'content.post';
  resource: Readonly<{ route: number; id: string }>;
  action: 'post:read';
}>;

/** A fixed-edition benefit retains the exact immutable revision and digest. */
export type ContentEditionBenefit = Readonly<{
  kind: 'content-edition';
  resourceType: 'content.edition';
  resource: Readonly<{ route: number; id: string }>;
  version: Readonly<{ revisionId: string; sha256: string }>;
  action: 'edition:read';
}>;

/** Closed Commerce-to-Access target contract; adding a target requires an explicit owner arm. */
export type AuthenticatedContentBenefit = ContentPostBenefit | ContentEditionBenefit;

/** Only the selected buyer and live request enter a native Commerce read. */
export type ContentBuyerRead<B extends AuthenticatedContentBenefit> = Readonly<{
  benefit: B;
  buyerAccountId: string;
  time: AuthoritativeTime;
  deadline: number;
}>;

/** Data from the current Commerce checkout. The shape alone proves nothing. */
export type ContentPurchaseObservation<B extends AuthenticatedContentBenefit> = ContentBuyerRead<B> &
  Readonly<{
    entitlementId: string;
    entitlementRevision: number;
  }>;

/** Only the selected native source receives Access's invocation-local completion. */
export type ContentBuyerSource<B extends AuthenticatedContentBenefit> = (
  input: ContentBuyerRead<B>,
  complete: (purchase: ContentPurchaseObservation<B> | null) => void,
) => Promise<void>;

/** Copy only the exact native selector; this is never entitlement evidence. */
export function copyContentEditionBenefit(benefit: ContentEditionBenefit): ContentEditionBenefit {
  if (
    benefit?.kind !== 'content-edition' ||
    benefit.resourceType !== 'content.edition' ||
    benefit.action !== 'edition:read' ||
    !Number.isInteger(benefit.resource?.route) ||
    benefit.resource.route < 0 ||
    benefit.resource.route > 65535 ||
    routeOf(benefit.resource.id) !== benefit.resource.route ||
    routeOf(benefit.version?.revisionId) === null ||
    typeof benefit.version.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(benefit.version.sha256)
  )
    throw new TypeError('Invalid native content edition benefit');
  return Object.freeze({
    kind: 'content-edition',
    resourceType: 'content.edition',
    action: 'edition:read',
    resource: Object.freeze({ route: benefit.resource.route, id: benefit.resource.id }),
    version: Object.freeze({ revisionId: benefit.version.revisionId, sha256: benefit.version.sha256 }),
  });
}

export function copyContentPostBenefit(benefit: ContentPostBenefit): ContentPostBenefit {
  if (
    benefit?.kind !== 'content-post' ||
    benefit.resourceType !== 'content.post' ||
    benefit.action !== 'post:read' ||
    !Number.isInteger(benefit.resource?.route) ||
    benefit.resource.route < 0 ||
    benefit.resource.route > 65535 ||
    routeOf(benefit.resource.id) !== benefit.resource.route
  )
    throw new TypeError('Invalid native content Post benefit');
  return Object.freeze({
    kind: 'content-post',
    resourceType: 'content.post',
    action: 'post:read',
    resource: Object.freeze({ route: benefit.resource.route, id: benefit.resource.id }),
  });
}

/** Content derives this exact routed key from its already selected native Post row. */
export function contentPostBenefitForPost(postId: string): ContentPostBenefit {
  const route = routeOf(postId);
  if (route === null) throw new TypeError('Invalid native content Post identity');
  return copyContentPostBenefit({
    kind: 'content-post',
    resourceType: 'content.post',
    resource: { route, id: postId },
    action: 'post:read',
  });
}

/** Exhaustive copy of the deliberately small native target union. */
export function copyAuthenticatedContentBenefit(benefit: AuthenticatedContentBenefit): AuthenticatedContentBenefit {
  switch (benefit?.kind) {
    case 'content-post':
      return copyContentPostBenefit(benefit);
    case 'content-edition':
      return copyContentEditionBenefit(benefit);
    default:
      throw new TypeError('Invalid authenticated Content benefit');
  }
}

export function contentEditionBenefitBinding(benefit: ContentEditionBenefit): string {
  const value = copyContentEditionBenefit(benefit);
  return JSON.stringify([
    value.kind,
    value.resourceType,
    value.resource.route,
    value.resource.id,
    value.version.revisionId,
    value.version.sha256,
    value.action,
  ]);
}

export function contentPostBenefitBinding(benefit: ContentPostBenefit): string {
  const value = copyContentPostBenefit(benefit);
  return JSON.stringify([value.kind, value.resourceType, value.resource.route, value.resource.id, value.action]);
}

export function authenticatedContentBenefitBinding(benefit: AuthenticatedContentBenefit): string {
  return benefit.kind === 'content-post' ? contentPostBenefitBinding(benefit) : contentEditionBenefitBinding(benefit);
}
