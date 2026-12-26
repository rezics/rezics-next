import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identifierPreview, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { isNativeEconomyId, marketPages, type MarketSearch } from './address';
import { type EconomyPreview, EconomyNotice, PageMoves } from './frame';
import { InventoryCopy, inventoryName, inventoryPeers } from './inventory';
import { ItemIdentity } from './item-identity';
import type { SellerViewData } from './native';

export type ChooseCopy = (item?: string, preview?: EconomyPreview) => void;

export function SellerChoice({
  data,
  search,
  locale,
  findItem,
  disabled,
  canList = true,
  canChange = true,
}: {
  canList?: boolean;
  canChange?: boolean;
  data: SellerViewData;
  search: MarketSearch;
  locale: string;
  findItem: ChooseCopy;
  disabled: boolean;
}) {
  const { ownedItem, copies } = data;
  const [code, setCode] = useState('');
  const rows = copies?.kind === 'ready' ? copies.value.items : [];
  const title = m.economy_choose_inventory();
  if (ownedItem.kind === 'ready') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ItemIdentity item={ownedItem.item} locale={locale} />
        {canChange && (
          <Button
            className="ui-control-sm"
            variant="outline"
            size="sm"
            type="button"
            disabled={disabled}
            onClick={() => findItem()}
          >
            {m.economy_change_item()}
          </Button>
        )}
      </div>
    );
  }
  return (
    <>
      {ownedItem.kind === 'missing' && (
        <p role="status" className="text-sm">
          {m.economy_item_not_found()}
        </p>
      )}
      {copies && (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h3 className="text-sm font-medium">{title}</h3>
            <PageMoves
              locale={locale}
              section={{ id: 'market-sell', title }}
              {...marketPages(search, 'copies', copies.kind === 'ready' ? copies.value.next : null)}
            />
          </div>
          {copies.kind !== 'ready' ? (
            <EconomyNotice kind={copies.kind} message={m.economy_inventory_unavailable()} />
          ) : rows.length ? (
            <ul className="max-h-80 divide-y overflow-y-auto">
              {rows.map((item) => {
                const peers = inventoryPeers(rows, item);
                const manageable = search.panel !== 'auctions' && !!item.listingId;
                const available = canList && item.marketable && !item.reserved && !item.listingId;
                return (
                  <li key={item.itemId} className="flex flex-wrap items-center gap-2 py-2">
                    <InventoryCopy item={item} peers={peers} locale={locale} />
                    {(available || manageable) && (
                      <Button
                        type="button"
                        className="ui-control-sm"
                        size="sm"
                        variant="outline"
                        disabled={disabled}
                        onClick={() => findItem(item.itemId, identifierPreview(item.itemId, peers))}
                      >
                        {manageable ? m.economy_inventory_listing() : m.economy_choose_copy()}
                        <span className="sr-only">
                          {' '}
                          {inventoryName(item)}
                          {peers.length > 1 && ` · ${shortenIdentifier(item.itemId, peers)}`}
                        </span>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-2 text-sm text-muted-foreground">{m.economy_inventory_no_items()}</p>
          )}
        </div>
      )}
      <NativeDisclosure label={m.economy_find_by_code()}>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!disabled && isNativeEconomyId(code)) findItem(code);
          }}
        >
          <label className="min-w-0 flex-1 basis-40 space-y-1 text-sm">
            <span>{m.economy_owned_item_id()}</span>
            <Input
              autoCapitalize="none"
              spellCheck={false}
              maxLength={64}
              required
              value={code}
              disabled={disabled}
              onChange={(event) => setCode(event.currentTarget.value)}
            />
          </label>
          <Button
            className="ui-control-sm"
            type="submit"
            size="sm"
            variant="outline"
            disabled={disabled || !isNativeEconomyId(code)}
          >
            {m.economy_find_owned_item()}
          </Button>
        </form>
      </NativeDisclosure>
    </>
  );
}
