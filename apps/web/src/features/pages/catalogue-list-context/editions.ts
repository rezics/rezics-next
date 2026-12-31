import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { catalogueText } from './model';

type Edition = {
  id: string;
  title: string;
  date?: string | undefined;
  description?: string | undefined;
  imprint?: string;
};

/** Compare only Editions with disclosed destinations in this window. Their titles and dates can both match. */
export function editionCues(editions: Edition[]) {
  const choices = editions.map(({ id, title, date, description, imprint }) => {
    const text = description?.trim();
    return { id, title, date, imprint, cue: text && text !== title ? catalogueText(text) : undefined };
  });
  const peers = identityPeers(
    choices,
    (item) => item.id,
    (item) => [item.title, item.date, item.cue, item.imprint],
  );
  return new Map(
    choices.map(({ id, cue }) => {
      const matches = peers.get(id);
      return [id, { cue, short: matches ? shortenIdentifier(id, matches) : undefined }] as const;
    }),
  );
}
