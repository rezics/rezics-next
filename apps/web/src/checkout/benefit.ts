import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { readPageAuthors } from '../identity/read';
import { locales, localizeHref } from '../paraglide/runtime.js';
import { UUID } from './price';
import { isMoneyUnit } from './money-schema';

type NativeOffer = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['offers']>['get']>>['data']>['offer'];
export type ContentEditionTerms = NonNullable<NativeOffer['contentEdition']>;
export type ContentPostTerms = NonNullable<NativeOffer['contentPost']>;
export type CapturedBenefit =
  | { kind: 'mapped'; terms: ContentEditionTerms | ContentPostTerms }
  | { kind: 'unknown' | 'unavailable' };

/** Discovery and checkout must agree about which captured terms a buyer can accept. */
export function hasPurchaseTerms(moneyUnit: unknown, taxBehavior: unknown, benefit: CapturedBenefit | undefined) {
  return isMoneyUnit(moneyUnit) && taxBehavior === 'exclusive' && benefit?.kind === 'mapped';
}

const id = v.pipe(v.string(), v.regex(UUID));
const boundedText = v.pipe(v.string(), v.minLength(1), v.maxLength(256));
const postTermsSchema = v.strictObject({
  benefit: v.strictObject({
    kind: v.literal('content-post'),
    resourceType: v.literal('content.post'),
    resource: v.strictObject({ route: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535)), id }),
    action: v.literal('post:read'),
  }),
  creatorAccountId: id,
  targetSubjectId: id,
  saleTermsReference: v.literal('content-post-revisions-v1'),
  delivery: v.literal('eligible-post-revisions'),
  acquisition: v.literal('one-time-account-bound'),
  quantity: v.literal(1),
});

/** Accept only the sanitized native Post terms for this captured target. */
export function isContentPostTerms(value: unknown, targetSubjectId: string): value is ContentPostTerms {
  return v.is(postTermsSchema, value) && value.targetSubjectId === targetSubjectId;
}

// Commerce's sanitized HTTP DTO, not the internal capture or Content's revision response.
const termsSchema = v.strictObject({
  benefit: v.strictObject({
    kind: v.literal('content-edition'),
    resourceType: v.literal('content.edition'),
    resource: v.strictObject({ route: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535)), id }),
    version: v.strictObject({ revisionId: id, sha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)) }),
    action: v.literal('edition:read'),
  }),
  creatorAccountId: id,
  targetSubjectId: id,
  source: v.strictObject({ licence: boundedText }),
  saleTermsReference: boundedText,
  delivery: v.literal('fixed-content-edition'),
  acquisition: v.literal('one-time-account-bound'),
  quantity: v.literal(1),
});

/** Preserve historical absence and the exact supplied capture; never fill it from today's offer or subject. */
export function capturedBenefit(value: unknown, targetSubjectId: string, post?: unknown): CapturedBenefit {
  if (post != null) {
    return value === null && isContentPostTerms(post, targetSubjectId)
      ? { kind: 'mapped', terms: post }
      : { kind: 'unavailable' };
  }
  if (value === null || value === undefined) return { kind: 'unknown' };
  if (!v.is(termsSchema, value) || value.targetSubjectId !== targetSubjectId) return { kind: 'unavailable' };
  return { kind: 'mapped', terms: value };
}

/** An active historical entitlement is usable here only for these exact accepted terms. */
export function sameCapturedBenefit(a: CapturedBenefit | undefined, b: CapturedBenefit): boolean {
  if (a?.kind !== 'mapped' || b.kind !== 'mapped') return false;
  const x = a.terms;
  const y = b.terms;
  if (
    x.creatorAccountId !== y.creatorAccountId ||
    x.targetSubjectId !== y.targetSubjectId ||
    x.saleTermsReference !== y.saleTermsReference ||
    x.benefit.resource.route !== y.benefit.resource.route ||
    x.benefit.resource.id !== y.benefit.resource.id
  )
    return false;
  if (x.delivery === 'eligible-post-revisions') return y.delivery === x.delivery;
  return (
    y.delivery === x.delivery &&
    x.source.licence === y.source.licence &&
    x.benefit.version.revisionId === y.benefit.version.revisionId &&
    x.benefit.version.sha256 === y.benefit.version.sha256
  );
}

/** Navigation only. The served Content reader reauthorizes the current viewer and immutable source. */
export function benefitReaderHref(benefit: CapturedBenefit, active: boolean, locale: string): string | null {
  const language = locales.find((candidate) => candidate === locale);
  if (!active || benefit.kind !== 'mapped' || benefit.terms.delivery !== 'fixed-content-edition' || !language)
    return null;
  return localizeHref(`/editions/${encodeURIComponent(benefit.terms.benefit.resource.id)}`, { locale: language });
}

/** One optional public identity point for a detail's actual captured creator; never a subject's author. */
export async function benefitCreator(client: KernelClient, benefit: CapturedBenefit) {
  if (benefit.kind !== 'mapped') return undefined;
  const id = benefit.terms.creatorAccountId;
  const author = (await readPageAuthors(client, [id]))?.[id];
  if (!author || author.id !== id || author.state === 'deleted') return undefined;
  return {
    creatorName: author.displayName || (author.handle ? `@${author.handle}` : undefined),
    creatorHandle: author.handle,
  };
}

export async function benefitCreatorName(client: KernelClient, benefit: CapturedBenefit) {
  return (await benefitCreator(client, benefit))?.creatorName;
}
