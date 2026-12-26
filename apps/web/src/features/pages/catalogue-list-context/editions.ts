import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { catalogueText } from './model';

type Edition = { id: string; title: string; date?: string | undefined; description?: string | undefined };

/** Compare only Editions with disclosed destinations in this window. Their titles and dates can both match. */
export function editionCues(editions: Edition[]) {
  const choices = editions.map(({ id, title, date, description }) => {
    const text = description?.trim();
    return { id, title, date, cue: text && text !== title ? catalogueText(text) : undefined };
  });
  const peers = identityPeers(
    choices,
    (item) => item.id,
    (item) => [item.title, item.date, item.cue],
  );
  return new Map(
    choices.map(({ id, cue }) => {
      const matches = peers.get(id);
      return [id, { cue, short: matches ? shortenIdentifier(id, matches) : undefined }] as const;
    }),
  );
}
