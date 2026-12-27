import * as v from 'valibot';
import { readWithin } from '../kernel/read-deadline';
import type { WithdrawalOpening } from './contract';
import type { HostedOwnerBook } from './hosted-contract';
import { readPublicOpeningTitle } from './hosted-release-reader-link-public';
import { manuscriptInput } from './manuscript-contract';

/** Only the public opening matched to this release can supply its label. */
export async function withdrawalOpening(
  item: HostedOwnerBook,
  signal: AbortSignal,
): Promise<WithdrawalOpening | 'stale' | undefined> {
  if (item.threadId !== null) return;
  const { catalogueId, publishedRevisionId, publicationId } = item;
  if (!publishedRevisionId || !publicationId) return 'stale';
  const data = {
    catalogueId,
    openingRevisionId: publishedRevisionId,
    expectedPublicationId: publicationId,
    hasRelease: true,
  };
  const observed = await readWithin((signal) => readPublicOpeningTitle({ data, signal }), signal, 5000).catch(
    () => null,
  );
  if (observed && typeof observed === 'object' && observed.changed) return 'stale';
  return {
    publishedTitle: v.is(manuscriptInput.entries.title, observed) ? observed : null,
    draftTitle: item.title,
  };
}
