import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChevronRight } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { AccountChoiceLabel, type AccountChoice } from '../accounts/account-picker';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import type { TeamResult } from './team-asset-server';

type Page = Extract<TeamResult, { kind: 'licenses' }>['licenses'];
type Order = Page['orders'][number];
type Request = { before?: string; orderId?: string };
const reference = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function TeamPurchasePicker({
  locale,
  read,
  onChange,
}: {
  locale: string;
  read: (input: Request, signal: AbortSignal) => Promise<Page>;
  onChange: (orderId: string | null) => void;
}) {
  const visit = useId();
  const [history, setHistory] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [exact, setExact] = useState('');
  const [chosen, choose] = useState<Order | null>(null);
  const before = history.at(-1);
  const location: Request = exact ? { orderId: exact } : before ? { before } : {};
  const page = useQuery({
    queryKey: ['linkable-orders', visit, location],
    retry: false,
    gcTime: 0,
    enabled: !chosen,
    queryFn: ({ signal }) => read(location, signal),
  });
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  function details(order: Order) {
    return [
      order.kind,
      order.version,
      formatter.format(new Date(order.createdAt)),
      m.library_team_seats() + ' ' + order.seats,
    ].join(' · ');
  }
  const orders = page.data?.orders ?? [];
  const peers = identityPeers(
    orders,
    (order) => order.orderId,
    (order) => [order.title, details(order)],
  );
  function title(order: Order) {
    const group = peers.get(order.orderId);
    return (
      <span className="grid min-w-0 gap-1 text-start wrap-anywhere">
        <span className="font-medium">
          {order.title}{' '}
          {group && (
            <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
              {shortenIdentifier(order.orderId, group)}
            </bdi>
          )}
        </span>
        <span className="text-sm text-muted-foreground">{details(order)}</span>
      </span>
    );
  }
  const needle = input.trim().toLowerCase();
  const valid = reference.test(needle);
  const lookup = () => {
    if (!valid) return;
    if (exact === needle) void page.refetch();
    else setExact(needle);
  };
  if (chosen)
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        {title(chosen)}
        <Button
          variant="outline"
          type="button"
          onClick={() => {
            choose(null);
            onChange(null);
          }}
        >
          {m.collection_workbench_clear_selection()}
        </Button>
      </div>
    );
  return (
    <div className="min-w-0 space-y-2">
      <NativeDisclosure label={m.library_team_order()} open={exact ? true : undefined}>
        <div className="flex min-w-0 items-center gap-2">
          <Input
            aria-label={m.library_team_order()}
            className="min-w-0"
            value={input}
            autoComplete="off"
            maxLength={36}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                lookup();
              }
            }}
            onChange={(event) => {
              setInput(event.currentTarget.value);
              setExact('');
            }}
          />
          <Button type="button" variant="outline" disabled={!valid} onClick={lookup}>
            {m.search_submit()}
          </Button>
        </div>
        {input && (
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setInput('');
              setExact('');
            }}
          >
            {m.collection_workbench_clear_selection()}
          </Button>
        )}
      </NativeDisclosure>
      {page.isPending ? (
        <p role="status">{m.library_collections_preparing()}</p>
      ) : page.isError ? (
        <>
          <p role="status">{m.library_team_recheck()}</p>
          <Button type="button" variant="outline" onClick={() => void page.refetch()}>
            {m.subject_view_retry()}
          </Button>
        </>
      ) : !orders.length ? (
        <p role="status">{m.library_team_no_licenses()}</p>
      ) : (
        <ul className="divide-y">
          {orders.map((order) => (
            <li key={order.orderId}>
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full justify-between px-1 py-2 whitespace-normal"
                onClick={() => {
                  choose(order);
                  onChange(order.orderId);
                }}
              >
                {title(order)} <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {!exact && before && (
          <Button type="button" variant="outline" onClick={() => setHistory(history.slice(0, -1))}>
            {m.buyer_history_previous()}
          </Button>
        )}
        {!exact && page.data?.next && (
          <Button type="button" variant="outline" onClick={() => setHistory([...history, page.data!.next!])}>
            {m.buyer_history_next()}
          </Button>
        )}
      </div>
    </div>
  );
}

/** A single bounded public lookup is sufficient for the currently visible members. */
export function TeamMemberList<T>({
  members,
  memberId,
  read,
  children,
}: {
  members: readonly T[];
  memberId: (member: T) => string;
  read: (ids: string[], signal: AbortSignal) => Promise<AccountChoice[]>;
  children: (member: T) => ReactNode;
}) {
  const visit = useId();
  const [start, setStart] = useState(0);
  const visible = members.slice(start, start + 12);
  const ids = visible.map(memberId);
  const names = useQuery({
    queryKey: ['workspace-members', visit, ids],
    retry: false,
    gcTime: 0,
    enabled: !!ids.length,
    queryFn: ({ signal }) => read(ids, signal),
  });
  return (
    <>
      <ul className="divide-y">
        {visible.map((item) => {
          const id = memberId(item);
          const person = names.data?.find((entry) => entry.id === id);
          return (
            <li key={id} className="flex flex-wrap items-center gap-2 py-2">
              {person ? (
                <AccountChoiceLabel account={person} peers={ids} />
              ) : (
                <ResourceIdentifier value={id} peers={ids} />
              )}
              {children(item)}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {start > 0 && (
          <Button type="button" variant="outline" onClick={() => setStart(start - 12)}>
            {m.buyer_history_previous()}
          </Button>
        )}
        {start + 12 < members.length && (
          <Button type="button" variant="outline" onClick={() => setStart(start + 12)}>
            {m.buyer_history_next()}
          </Button>
        )}
      </div>
    </>
  );
}
