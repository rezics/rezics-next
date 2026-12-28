import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { ComparisonKey } from './comparison-key';

// The private bookmark and its publication remain identifiable even when the chapter is withheld.
export function comparisonLabels(target: ComparisonKey, peers: ComparisonKey[]) {
  const publication = shortenIdentifier(
    target.publicationRevisionId,
    peers.map((item) => item.publicationRevisionId),
  );
  const bookmark = shortenIdentifier(
    target.id,
    peers.map((item) => item.id),
  );
  const labels: string[] = [
    m.library_passage_release({ ref: publication }),
    m.library_comparison_bookmark({ ref: bookmark }),
  ];
  if (target.blockId) {
    const blocks = peers.flatMap((item) => (item.blockId ? [item.blockId] : []));
    labels.push('§ ' + shortenIdentifier(target.blockId, blocks));
  }
  return labels;
}

export function ComparisonReference({ target, peers }: { target: ComparisonKey; peers: ComparisonKey[] }) {
  return (
    <span className="inline-flex max-w-full flex-wrap gap-x-2 text-xs text-muted-foreground">
      {comparisonLabels(target, peers).map((label) => (
        <bdi key={label}>{label}</bdi>
      ))}
    </span>
  );
}

export function PairReferences({ pair, peers }: { pair: ComparisonKey[]; peers: ComparisonKey[] }) {
  return pair.map((target, index) => (
    <span key={index} className="flex min-w-0 items-baseline gap-2 text-xs">
      <span className="font-semibold">{index === 0 ? 'A' : 'B'}</span>
      <ComparisonReference target={target} peers={peers} />
    </span>
  ));
}
