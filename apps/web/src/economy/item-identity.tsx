import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { EconomyLink } from './frame';

export type MarketItem = { itemId: string; itemName: string };

/** A release names the work. Its short reference distinguishes one issued copy. */
export function ItemIdentity({
  item,
  peers,
  locale,
  href,
  current,
}: {
  item: MarketItem;
  locale: string;
  peers?: readonly string[] | undefined;
  href?: string | undefined;
  current?: boolean | undefined;
}) {
  const { itemName, itemId } = item;
  const standalone = itemName === itemId;
  const showCopy = !standalone && (!peers || new Set(peers).size > 1);
  const name = standalone ? shortenIdentifier(itemId, peers) : itemName;
  if (standalone && !href && name !== itemId)
    return <ResourceIdentifier value={itemId} locale={locale} peers={peers} label={m.economy_auction_item()} />;
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      {href ? (
        <EconomyLink href={href} current={!!current}>
          <bdi>{name}</bdi>
          {showCopy && <span className="sr-only"> · {shortenIdentifier(itemId, peers)}</span>}
        </EconomyLink>
      ) : (
        <bdi className="font-semibold">{name}</bdi>
      )}
      {showCopy && <ResourceIdentifier value={itemId} locale={locale} peers={peers} label={m.economy_auction_item()} />}
    </span>
  );
}
