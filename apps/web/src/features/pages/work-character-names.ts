import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Item } from './overview-context';
import { editionDescriptionLabel } from './work-description';

function clue(item: Item) {
  return editionDescriptionLabel(item.summary?.description, item.label.text);
}

/** Only names in the currently visible window may affect how a character is identified. */
export function characterHints(visible: readonly Item[]) {
  const names = identityPeers(
    visible,
    (item) => item.id,
    (item) => [item.label.text],
  );
  const ties = identityPeers(
    visible,
    (item) => item.id,
    (item) => [item.label.text, clue(item)],
  );
  return (item: Item) => {
    const peers = names.get(item.id);
    return peers && ((!ties.has(item.id) && clue(item)) || shortenIdentifier(item.id, peers));
  };
}
