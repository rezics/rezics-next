import { identifierPreview, identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useContext } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { EconomyLink, EconomyPreviewContext } from './frame';

export type MarketItem = { itemId: string; itemName: string };
type Visible = string | boolean | undefined | null;

/** A copy can return to the market. Only facts shown in this directory distinguish its visits. */
export function marketReferences<T extends MarketItem>(
  rows: readonly T[],
  key: (row: T) => string,
  visible: (row: T) => Visible[],
) {
  const copies = identityPeers(
    rows,
    (row) => row.itemId,
    (row) => [row.itemName === row.itemId ? null : row.itemName],
  );
  const visits = identityPeers(rows, key, (row) => {
    const peers = copies.get(row.itemId);
    return [
      row.itemName === row.itemId ? null : row.itemName,
      row.itemName === row.itemId || peers ? shortenIdentifier(row.itemId, peers) : null,
      ...visible(row),
    ];
  });
  function reference(value: string, label: string) {
    const peers = visits.get(value);
    return peers && { value, label, peers };
  }
  return { copies, visits, reference };
}

/** A release names the work. A copy and its repeated offers or trades have separate identities. */
export function ItemIdentity({
  item,
  peers,
  locale,
  href,
  current,
  reference,
}: {
  item: MarketItem;
  locale: string;
  peers?: readonly string[] | undefined;
  href?: string | undefined;
  current?: boolean | undefined;
  reference?: { value: string; peers: readonly string[]; label: string } | undefined;
}) {
  const { itemName, itemId } = item;
  const selected = useContext(EconomyPreviewContext);
  const standalone = itemName === itemId;
  const showCopy = !standalone && (!peers || peers.length > 1);
  const copy = !peers && selected?.value === itemId ? selected : identifierPreview(itemId, peers ?? []);
  const receipt = reference && identifierPreview(reference.value, reference.peers);
  const name = standalone ? copy.text : itemName;
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      {href ? (
        <EconomyLink href={href} current={!!current} preview={receipt ?? copy}>
          <bdi>{name}</bdi>
          {showCopy && <span className="sr-only"> · {copy.text}</span>}
          {reference && receipt && (
            <span className="sr-only">
              {' '}
              · {reference.label} · {receipt.text}
            </span>
          )}
        </EconomyLink>
      ) : standalone && name !== itemId ? (
        <ResourceIdentifier value={itemId} locale={locale} preview={copy} label={m.economy_auction_item()} />
      ) : (
        <bdi className="font-semibold">{name}</bdi>
      )}
      {showCopy && (
        <ResourceIdentifier value={itemId} locale={locale} preview={copy} label={m.economy_auction_item()} />
      )}
      {reference && (
        <ResourceIdentifier value={reference.value} locale={locale} preview={receipt} label={reference.label} />
      )}
    </span>
  );
}
