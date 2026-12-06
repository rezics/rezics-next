const unavailableReactionCounts = Object.freeze({});

import type { KernelClient } from '@rezics/client';

type RealmHome = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['realms']>['home']['get']>>['data']>;
export type BoardOpeningCard = Extract<RealmHome['discussions'], { state: 'current' }>['threads'][number];
export type BoardOpeningReactionOrigin = Readonly<{
  key: string;
  reader: string | null;
  isCurrent(): boolean;
}>;
/** Advice never opens a signed-in mutation slot without the reaction owner's reconciliation contract. */
export function boardOpeningReaction(
  card: Pick<BoardOpeningCard, 'interaction' | 'actions'>,
  signedIn: boolean,
  origin: BoardOpeningReactionOrigin,
) {
  const counts = card.interaction.counts;
  const admitted =
    signedIn &&
    card.actions.react === 'allowed' &&
    card.interaction.viewer.state === 'current' &&
    origin.reader !== null &&
    origin.isCurrent();
  return {
    target: card.interaction.target,
    // Keep the retained map identity so a row rerender preserves the settled point read.
    counts: counts.state === 'as-of' ? counts.values : unavailableReactionCounts,
    completeCounts: false,
    value: card.interaction.viewer.state === 'current' ? card.interaction.viewer.reaction : null,
    personalReady: admitted,
    signInAllowed: card.actions.react === 'sign-in',
    settleWithRead: admitted,
    reactionOrigin: { ...origin },
    ...(counts.state === 'as-of' ? { sourceWatermark: { ...counts.source } } : {}),
  };
}
