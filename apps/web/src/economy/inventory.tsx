import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Clock3, LockKeyhole, Package, Tag } from 'lucide-react';
import type { ReactNode } from 'react';
import { Exposure } from '../kernel/exposure';
import { identifierPreview } from '@rezics/ui/short-identifier';
import { ItemIdentity } from './item-identity';
import { m } from '../paraglide/messages.js';
import { economyHref, type InventorySearch } from './address';
import { formatEconomyAmount } from './amount';
import { EconomyDirectory, EconomyLink, EconomyNotice, PageMoves } from './frame';
import type { EconomyAdmission, InventoryViewData } from './native';

export type HeldItem = Extract<InventoryViewData['items'], { kind: 'ready' }>['value']['items'][number];
type Quantity = Extract<InventoryViewData['balances'], { kind: 'ready' }>['value']['balances'][number];
type View = {
  data: InventoryViewData;
  search: InventorySearch;
  locale: string;
  admission: EconomyAdmission;
  retry: () => void;
  canSubmit: boolean;
};

export function inventoryName(item: HeldItem) {
  return item.release ? `${item.release.packageId} · ${item.release.releaseId}` : item.definitionId;
}

function state(item: HeldItem) {
  if (item.listingId) return 'listed';
  if (item.reserved) return 'reserved';
  return item.marketable ? 'available' : 'bound';
}
const states = {
  listed: [Tag, m.economy_inventory_listed],
  reserved: [Clock3, m.economy_inventory_reserved],
  available: [Package, m.economy_inventory_available],
  bound: [LockKeyhole, m.economy_inventory_bound],
} as const;

export function inventoryPeers(items: HeldItem[], item: HeldItem) {
  const name = inventoryName(item);
  const status = state(item);
  return items.filter((row) => state(row) === status && inventoryName(row) === name).map((row) => row.itemId);
}

export function InventoryCopy({ item, peers, locale }: { item: HeldItem; peers: string[]; locale: string }) {
  const [Icon, status] = states[state(item)];
  return (
    <div className="min-w-0 flex-1 basis-40">
      <h3 className="flex min-h-6 items-center font-semibold">
        {peers.length > 1 || inventoryName(item) === item.itemId ? (
          <ItemIdentity item={{ itemName: inventoryName(item), itemId: item.itemId }} peers={peers} locale={locale} />
        ) : (
          <bdi>{inventoryName(item)}</bdi>
        )}
      </h3>
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        {status()}
      </p>
    </div>
  );
}

function ItemRow({
  item,
  peers,
  cursor,
  admission,
  locale,
  canSubmit,
}: Pick<View, 'admission' | 'locale' | 'canSubmit'> & {
  item: HeldItem;
  peers: string[];
  cursor?: string | undefined;
}) {
  const listed = item.listingId !== null;
  const available = item.marketable && !item.reserved && !listed;
  const name = inventoryName(item);
  const preview = identifierPreview(item.itemId, peers);
  const short = preview.text;
  const target = name === item.itemId ? short : peers.length > 1 ? `${name} · ${short}` : name;
  const market = (panel: 'items' | 'auctions') =>
    economyHref(locale, {
      kind: 'market',
      search: { panel, item: item.itemId, ...(cursor ? { copies: cursor } : {}) },
    }) + '#market-sell';
  const sale = admission.items && admission.readOwnedItem && (listed || (available && canSubmit && admission.listItem));
  const auction =
    canSubmit &&
    available &&
    admission.auctions &&
    admission.readOwnedItem &&
    admission.readAuctionOptions &&
    admission.listAuction;
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 py-3">
      <InventoryCopy item={item} peers={peers} locale={locale} />
      {(sale || auction) && (
        <div className="flex flex-wrap items-center gap-x-4 text-sm">
          {sale && (
            <EconomyLink
              preview={preview}
              className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
              href={market('items')}
            >
              {listed ? m.economy_inventory_listing() : m.economy_list_item()}
              <span className="sr-only"> {target}</span>
            </EconomyLink>
          )}
          {auction && (
            <EconomyLink href={market('auctions')} preview={preview}>
              {m.economy_inventory_auction()}
              <span className="sr-only"> {target}</span>
            </EconomyLink>
          )}
        </div>
      )}
    </li>
  );
}

function QuantityRow({ row, locale, wallet }: { row: Quantity; locale: string; wallet: boolean }) {
  const name = <bdi>{row.asset.id}</bdi>;
  const amount = (value: string) => formatEconomyAmount(locale, value, row.asset.scale);
  return (
    <li className="min-w-0 space-y-2 py-3">
      <h3 className="font-semibold">
        {wallet ? (
          <EconomyLink
            href={economyHref(locale, { kind: 'wallet', search: { asset: row.asset.id } }) + '#wallet-statement'}
          >
            {name}
          </EconomyLink>
        ) : (
          name
        )}
      </h3>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums [&_dt]:text-muted-foreground [&>div]:min-w-20">
        <div>
          <dt>{m.economy_inventory_free()}</dt>
          <dd className="font-semibold">{amount(row.available)}</dd>
        </div>
        <div>
          <dt>{m.economy_inventory_held()}</dt>
          <dd>{amount(row.held)}</dd>
        </div>
        {row.restricted !== '0' && (
          <div>
            <dt>{m.economy_inventory_restricted()}</dt>
            <dd>{amount(row.restricted)}</dd>
          </div>
        )}
        <div>
          <dt>{m.economy_inventory_total()}</dt>
          <dd>{amount(row.posted)}</dd>
        </div>
      </dl>
    </li>
  );
}

export function InventoryView({ data, search, locale, admission, retry, canSubmit }: View) {
  function directory(name: keyof InventorySearch, title: string, rows: ReactNode) {
    const result = data[name];
    if (!result) return null;
    const { [name]: cursor, ...first } = search;
    const next = result.kind === 'ready' && result.value.next;
    const id = 'inventory-' + name;
    const jump =
      name === 'items' && data.balances
        ? 'inventory-balances'
        : name === 'balances' && data.items
          ? 'inventory-items'
          : null;
    return (
      <EconomyDirectory
        id={id}
        title={title}
        actions={
          <div className="flex min-h-12 flex-wrap items-center gap-x-5 text-sm">
            {jump && (
              <div className="@4xl/inventory:hidden">
                <EconomyLink href={'#' + jump}>
                  {name === 'items' ? m.economy_inventory_balances() : m.economy_inventory_items()}
                </EconomyLink>
              </div>
            )}
            <PageMoves
              locale={locale}
              section={{ id, title }}
              first={cursor ? { kind: 'inventory', search: first } : undefined}
              next={next ? { kind: 'inventory', search: { ...first, [name]: next } } : undefined}
            />
          </div>
        }
      >
        {result.kind === 'ready' ? (
          rows
        ) : (
          <div className="py-4">
            <EconomyNotice
              kind={result.kind}
              retry={retry}
              message={result.kind === 'unavailable' ? m.economy_inventory_unavailable() : undefined}
            />
          </div>
        )}
      </EconomyDirectory>
    );
  }

  const items = data.items?.kind === 'ready' && data.items.value.items;
  const balances = data.balances?.kind === 'ready' && data.balances.value.balances;
  return (
    <>
      <div
        className={
          data.items && data.balances
            ? '@container/inventory grid min-w-0 items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
            : 'min-w-0'
        }
      >
        {directory(
          'items',
          m.economy_inventory_items(),
          items && items.length ? (
            <ul className="divide-y">
              {items.map((item) => (
                <ItemRow
                  key={item.itemId}
                  item={item}
                  peers={inventoryPeers(items, item)}
                  cursor={search.items}
                  locale={locale}
                  admission={admission}
                  canSubmit={canSubmit}
                />
              ))}
            </ul>
          ) : (
            <p className="py-4 text-muted-foreground">{m.economy_inventory_no_items()}</p>
          ),
        )}
        {directory(
          'balances',
          m.economy_inventory_balances(),
          balances && balances.length ? (
            <ul className="divide-y">
              {balances.map((row) => (
                <QuantityRow key={row.asset.id} row={row} locale={locale} wallet={admission.wallet} />
              ))}
            </ul>
          ) : (
            <p className="py-4 text-muted-foreground">{m.economy_inventory_no_balances()}</p>
          ),
        )}
      </div>
      <Exposure operation="copy.list">
        <div className="text-sm">
          <EconomyLink href={`/${locale}/library/copies`}>{m.economy_inventory_library()}</EconomyLink>
        </div>
      </Exposure>
    </>
  );
}
