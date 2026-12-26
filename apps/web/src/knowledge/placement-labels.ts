import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { KnowledgePlacementRow } from './navigation-read';

/** Keep placement labels in breadcrumbs and reviews. Writes still take the admitted row's ID. */
export function placementLabels(rows: readonly KnowledgePlacementRow[]) {
  const duplicates = identityPeers(
    rows,
    (row) => row.placementId,
    (row) => [row.title],
  );
  return (row: KnowledgePlacementRow) => {
    const peers = duplicates.get(row.placementId);
    return peers ? row.title + ' · ' + shortenIdentifier(row.placementId, peers) : row.title;
  };
}
