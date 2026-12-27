import type { Locale } from '../paraglide/runtime.js';
import type { WithdrawalOpening } from './contract';
import { withdrawalOpening } from './hosted-withdrawal-opening';
import { hostedPublicationPointNative as native, publishHostedBook } from './hosted-actions';
import {
  hostedOpeningRevisionId,
  hostedOpeningVisibility,
  sameHostedViewer,
  releaseWasReplaced,
  type HostedOwnedBook,
  type HostedOwnerViewer,
} from './hosted-contract';

export type WithdrawalReview = Readonly<{
  catalogueId: string;
  expectedRevisionId: string;
  expectedPublicationId: string;
  expectedViewer: HostedOwnerViewer;
  expiresAt: number;
  opening?: WithdrawalOpening;
}>;

export type WithdrawalIntent = Readonly<{
  review: WithdrawalReview;
  idempotencyKey: string;
  csrfToken: string;
  locale: Locale;
}>;

/** An unavailable slot still proves a nonempty release. Never turn its page into an editable outline. */
export async function currentReleaseExtent(
  catalogueId: string,
  publicationId: string,
  signal: AbortSignal,
  expectedSource?: string,
): Promise<'empty' | 'nonempty' | 'stale' | 'unavailable'> {
  const metadata = await native.readMetadata({ catalogueId, kind: 'publication' }, signal);
  if (!metadata.ok || signal.aborted) return 'unavailable';
  const revision = metadata.value;
  if (revision.revisionId !== publicationId || (expectedSource && revision.sourceRevisionId !== expectedSource))
    return 'stale';
  const page = await native.readOutlineWindow({ revision, cursor: null }, signal);
  if (!page.ok || signal.aborted) return 'unavailable';
  if (page.value.items.length) return 'nonempty';
  return page.value.nextCursor === null ? 'empty' : 'unavailable';
}

/** Re-admit the same owner and both heads after observing the immutable release. */
export async function reviewWithdrawal(
  owner: HostedOwnedBook,
  signal: AbortSignal,
): Promise<WithdrawalReview | 'stale' | 'unavailable' | 'denied'> {
  const { item, viewer } = owner;
  const fresh = await native.readOwn(viewer.accountId, item.catalogueId, signal, viewer);
  if (!fresh.ok) return fresh.error.kind === 'denied' ? 'denied' : 'unavailable';
  const current = fresh.value.item;
  if (
    signal.aborted ||
    !sameHostedViewer(viewer, fresh.value.viewer) ||
    current.catalogueId !== item.catalogueId ||
    current.threadId !== item.threadId ||
    hostedOpeningRevisionId(current) !== hostedOpeningRevisionId(item) ||
    hostedOpeningVisibility(current) !== 'published' ||
    current.headRevisionId !== item.headRevisionId ||
    !current.publicationId ||
    current.publicationId !== item.publicationId
  )
    return 'stale';
  const opening = await withdrawalOpening(current, signal);
  if (signal.aborted || opening === 'stale') return 'stale';
  return {
    ...(opening ? { opening } : {}),
    catalogueId: current.catalogueId,
    expectedRevisionId: current.headRevisionId,
    expectedPublicationId: current.publicationId,
    expectedViewer: { ...viewer },
    expiresAt: Date.now() + 5 * 60_000,
  };
}

/** Only a confirmed withdrawal constructs an empty selection. Replay enters the same owner-bound command. */
export async function withdrawRelease(
  intent: WithdrawalIntent,
  signal: AbortSignal,
): Promise<{ revisionId: string } | { replacedPublicationId: string } | 'stale' | 'denied' | 'uncertain'> {
  const { review, idempotencyKey, csrfToken, locale } = intent;
  const { catalogueId, expectedRevisionId, expectedPublicationId, expectedViewer } = review;
  const result = await publishHostedBook({
    data: {
      catalogueId,
      expectedViewer,
      idempotencyKey,
      locale,
      body: { expectedRevisionId, expectedPublicationId, occurrenceIds: [] },
    },
    signal,
    headers: { 'X-CSRF-Token': csrfToken },
  });
  if (!result.ok) {
    if (result.error.kind === 'denied') return 'denied';
    if (result.error.kind === 'invalid' || result.error.kind === 'stale') return 'stale';
    return 'uncertain';
  }
  const { revision, placements } = result.value;
  if (
    signal.aborted ||
    revision.catalogueId !== catalogueId ||
    revision.kind !== 'publication' ||
    revision.revisionId === expectedPublicationId ||
    revision.sourceRevisionId !== expectedRevisionId ||
    placements.length !== 0
  )
    return 'uncertain';
  const owner = await native.readOwn(expectedViewer.accountId, catalogueId, signal, expectedViewer);
  if (
    signal.aborted ||
    !owner.ok ||
    !sameHostedViewer(owner.value.viewer, expectedViewer) ||
    owner.value.item.catalogueId !== catalogueId
  )
    return 'uncertain';
  if (releaseWasReplaced(expectedPublicationId, revision.revisionId, owner.value.item.publicationId))
    return { replacedPublicationId: revision.revisionId };
  if (owner.value.item.publicationId !== revision.revisionId) return 'uncertain';
  const current = await currentReleaseExtent(catalogueId, revision.revisionId, signal, expectedRevisionId);
  return current === 'empty' ? { revisionId: revision.revisionId } : 'uncertain';
}
