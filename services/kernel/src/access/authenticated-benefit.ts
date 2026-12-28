import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { requireAccessDeadline } from './unavailable.ts';
import {
  authenticatedContentBenefitBinding,
  copyContentEditionBenefit,
  copyContentPostBenefit,
  type AuthenticatedContentBenefit,
  type ContentEditionBenefit,
  type ContentEditionBuyerFact,
  type ContentEditionBuyerFactReader,
  type ContentPostBenefit,
  type ContentPostBuyerFact,
  type ContentPostBuyerFactReader,
} from './content-benefit.ts';

export type ContentBuyerFact = ContentEditionBuyerFact | ContentPostBuyerFact;

export type ContentEditionBuyerFactInput = Readonly<{
  benefit: ContentEditionBenefit;
  buyerAccountId: string;
  entitlementId: string;
  entitlementRevision: number;
  time: AuthoritativeTime;
  deadline: number;
}>;
export type ContentPostBuyerFactInput = Readonly<{
  benefit: ContentPostBenefit;
  buyerAccountId: string;
  entitlementId: string;
  entitlementRevision: number;
  time: AuthoritativeTime;
  deadline: number;
}>;

type FactData = Readonly<{
  benefit: AuthenticatedContentBenefit;
  buyerAccountId: string;
  entitlementId: string;
  entitlementRevision: number;
  time: AuthoritativeTime;
  deadline: number;
}>;

const facts = new WeakMap<object, FactData>();

/** Internal native issuer; Commerce supplies a validated current exact entitlement binding. */
export function createContentEditionBuyerFact(input: ContentEditionBuyerFactInput): ContentEditionBuyerFact {
  const benefit = copyContentEditionBenefit(input.benefit);
  validateFactBinding(input, benefit.resource.route);
  const fact = Object.freeze({}) as ContentEditionBuyerFact;
  facts.set(fact, Object.freeze({ ...input, benefit }));
  return fact;
}

/** Internal native issuer; Commerce supplies the stable Post key, without a revision selector. */
export function createContentPostBuyerFact(input: ContentPostBuyerFactInput): ContentPostBuyerFact {
  const benefit = copyContentPostBenefit(input.benefit);
  validateFactBinding(input, benefit.resource.route);
  const fact = Object.freeze({}) as ContentPostBuyerFact;
  facts.set(fact, Object.freeze({ ...input, benefit }));
  return fact;
}

function validateFactBinding(
  input: Readonly<{
    buyerAccountId: string;
    entitlementId: string;
    entitlementRevision: number;
    time: AuthoritativeTime;
    deadline: number;
  }>,
  resourceRoute: number,
): void {
  const buyerRoute = routeOf(input.buyerAccountId);
  if (
    buyerRoute === null ||
    routeOf(input.entitlementId) !== buyerRoute ||
    !Number.isSafeInteger(input.entitlementRevision) ||
    input.entitlementRevision <= 0 ||
    resourceRoute < 0 ||
    resourceRoute > 65535
  )
    throw new TypeError('Invalid native entitlement binding');
  assertLifetime(input.time, input.deadline);
}

function assertLifetime(time: AuthoritativeTime, deadline: number): void {
  if (!Number.isFinite(deadline) || deadline <= 0) throw new TypeError('Invalid buyer fact deadline');
  requireAccessDeadline(deadline);
  if (!Number.isFinite(Date.parse(authoritativeTimeValue(time)))) throw new TypeError('Invalid buyer fact time');
}

function matchesFact(
  fact: unknown,
  input: Readonly<{
    benefit: AuthenticatedContentBenefit;
    buyerAccountId: string;
    time: AuthoritativeTime;
    deadline: number;
  }>,
): fact is ContentBuyerFact {
  if (typeof fact !== 'object' || fact === null) return false;
  const stored = facts.get(fact);
  if (
    !stored ||
    stored.time !== input.time ||
    stored.deadline !== input.deadline ||
    stored.buyerAccountId !== input.buyerAccountId ||
    stored.benefit.kind !== input.benefit.kind
  )
    return false;
  try {
    assertLifetime(stored.time, stored.deadline);
    return (
      routeOf(stored.buyerAccountId) !== null &&
      routeOf(stored.entitlementId) === routeOf(stored.buyerAccountId) &&
      Number.isSafeInteger(stored.entitlementRevision) &&
      stored.entitlementRevision > 0 &&
      authenticatedContentBenefitBinding(stored.benefit) === authenticatedContentBenefitBinding(input.benefit)
    );
  } catch {
    return false;
  }
}

/** Final exact-edition identity check. Structural, cloned and expired facts never match. */
export function matchesContentEditionBuyerFact(
  fact: unknown,
  input: Parameters<ContentEditionBuyerFactReader>[0],
): fact is ContentEditionBuyerFact {
  return input.benefit.kind === 'content-edition' && matchesFact(fact, input);
}

/** Final stable-Post identity check. A revision change cannot widen this selector to another Post. */
export function matchesContentPostBuyerFact(
  fact: unknown,
  input: Parameters<ContentPostBuyerFactReader>[0],
): fact is ContentPostBuyerFact {
  return input.benefit.kind === 'content-post' && matchesFact(fact, input);
}
