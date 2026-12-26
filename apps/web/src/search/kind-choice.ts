import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';
import { localizedLabel } from './results';
import type { DiscoveryKinds as Kinds } from './discovery';

type KindLabel = Pick<Kinds['values'][number], 'id' | 'labels'>;

function kindChoices(kinds: readonly KindLabel[], locale: string) {
  const rows = kinds.map(({ id, labels }) => {
    const label = localizedLabel(labels, locale);
    const text = label.text.trim();
    const unnamed = !text || (text === id && id.includes(':'));
    return {
      id,
      text: unnamed
        ? m.search_constraint_identity_kind_unavailable({}, { locale: isLocale(locale) ? locale : 'en' })
        : text,
      lang: unnamed ? locale : label.lang,
      unnamed,
    };
  });
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.text],
  );
  return rows.map((row) => {
    const matches = peers.get(row.id);
    const short = row.unnamed || matches ? shortenIdentifier(row.id, matches) : undefined;
    return { ...row, matches, short, name: short ? row.text + ' · ' + short : row.text };
  });
}

export type KindChoice = ReturnType<typeof kindChoices>[number];

/** Omitted choices may still name a selection, but they cannot add new destinations. */
export function namedKinds(
  directory: { values: readonly KindLabel[]; omitted?: readonly KindLabel[] | undefined } | undefined,
  selected: readonly string[],
  locale: string,
) {
  const items = new Map<string, KindLabel>((directory?.values ?? []).map((item) => [item.id, item]));
  for (const id of selected) {
    if (!items.has(id)) items.set(id, directory?.omitted?.find((item) => item.id === id) ?? { id, labels: {} });
  }
  return new Map(kindChoices([...items.values()], locale).map((item) => [item.id, item]));
}
