import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { ComparisonKey } from './comparison-key';

// The private bookmark and its publication remain identifiable even when the chapter is withheld.
export function ComparisonReference({ target, peers }: { target: ComparisonKey; peers: ComparisonKey[] }) {
  const publication = shortenIdentifier(
    target.publicationRevisionId,
    peers.map((item) => item.publicationRevisionId),
  );
  const bookmark = shortenIdentifier(
    target.id,
    peers.map((item) => item.id),
  );
  return (
    <span className="inline-flex max-w-full flex-wrap gap-x-2 text-xs text-muted-foreground">
      <bdi>{m.library_passage_release({ ref: publication })}</bdi>
      <bdi>{m.library_comparison_bookmark({ ref: bookmark })}</bdi>
      {target.blockId && (
        <bdi dir="ltr">
          §{' '}
          {shortenIdentifier(
            target.blockId,
            peers.flatMap((item) => (item.blockId ? [item.blockId] : [])),
          )}
        </bdi>
      )}
    </span>
  );
}
