import { useContext, useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import type { MenuEntry } from '@rezics/ui/menu';
import { m } from '../paraglide/messages.js';
import { SidebarContext } from '../shell/sidebar-controls';
import {
  defaults,
  isTuned,
  learn,
  rankPage,
  discoveryFocus,
  type Candidate,
  type Interests,
  type Tuning,
} from './tuning';
import { capCheckpoint, capHistory, rememberCaps } from './cap-history';
import { TuneFeed } from './tune-feed';

type Row = { id: string };
type Group<T> = { items: T[] };
type Session = {
  key: symbol;
  temporary: Map<string, Tuning>;
  learned: Map<string, Interests>;
  observed: WeakMap<Row, Map<string, Interests>>;
  orders: Map<string, WeakMap<Row, string[]>>;
};
const sessions = new WeakMap<object, Session>();
function sessionFor(owner: object) {
  let session = sessions.get(owner);
  if (!session) {
    session = { key: Symbol(), temporary: new Map(), learned: new Map(), observed: new WeakMap(), orders: new Map() };
    sessions.set(owner, session);
  }
  return session;
}
function bucket(rule: Tuning) {
  return rule.learning === 'shared' ? 'shared' : rule.id;
}

export function sessionFocus(owner: object | undefined, id: string, saved?: Tuning) {
  const rule = owner ? (sessionFor(owner).temporary.get(id) ?? saved) : saved;
  return rule && discoveryFocus(rule);
}

export function useFeedTuning<T extends Row, G extends Group<T>>({
  id,
  groups,
  describe,
  enabled,
  busy,
  manual,
  scope,
  position,
  order,
  onApply,
  home,
}: {
  id: string;
  groups: G[];
  describe: (item: T) => Candidate;
  enabled: boolean;
  busy: boolean;
  manual: G[] | undefined;
  scope: string | undefined;
  order: string;
  position: (group: G) => { cursor: string | undefined; next: string | undefined | null };
  onApply: (focus?: string) => void;
  home?: { stream: 'home' | 'following'; select: (id: string) => void } | undefined;
}) {
  const { settings, feedSession, pending, failed } = useContext(SidebarContext);
  const session = useMemo(() => (feedSession ? sessionFor(feedSession) : undefined), [feedSession]);
  const available = !!session && enabled && !pending && !failed;
  const [edit, setEdit] = useState<{ key: symbol; id: string; item?: string }>();
  const [, invalidate] = useState(0);
  const temporary = available && session.temporary.get(id);
  const saved = settings.feedTuning?.find((rule) => rule.id === id);
  const rule = temporary || saved || defaults(id);
  const until = rule.pause?.until;
  useEffect(() => {
    if (!available || !until || until <= Date.now()) return;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      const remaining = until - Date.now();
      if (remaining <= 0) invalidate((n) => n + 1);
      else timer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
    };
    expire();
    return () => clearTimeout(timer);
  }, [available, until]);
  const orders = available ? session.orders.get(id) : undefined;
  const active =
    available &&
    (!!temporary || isTuned(rule) || (!!orders && groups.some((g) => g.items[0] && orders.has(g.items[0]))));
  const limits = active && scope && rule.caps?.length ? JSON.stringify([scope, order, rule.caps]) : undefined;
  const input = manual ?? groups;
  let tail = limits && input[0] ? capHistory(limits, position(input[0]).cursor) : [];
  const checkpoints: ReturnType<typeof capCheckpoint>[] = [];
  const preceding = new Map<G, number[]>();
  let hidden = 0;
  const ranked = !active
    ? input
    : input.map((group, index) => {
        const { cursor, next } = position(group);
        const base = groups[index]!;
        const row = base.items[0];
        preceding.set(base, tail);
        if (limits && cursor) checkpoints.push(capCheckpoint(limits, cursor, tail));
        // An open can affect later batches. Keep the score inputs for an already visible batch stable.
        let interests: Interests | undefined;
        if (row && rule.learning !== 'off') {
          const key = bucket(rule);
          const observed = session.observed.get(row) ?? new Map<string, Interests>();
          interests = observed.get(key) ?? new Map(session.learned.get(key));
          observed.set(key, interests);
          session.observed.set(row, observed);
        }
        const page = rankPage(group.items, describe, rule, interests, row && orders?.get(row), {
          previous: tail,
          manual: !!manual,
        });
        tail = page.tail;
        hidden += page.filtered + page.limited;
        if (limits && next) checkpoints.push(capCheckpoint(limits, next, tail));
        return { ...group, items: page.items };
      });
  useEffect(() => {
    rememberCaps(checkpoints);
  });
  const opened = available && edit?.key === session.key && edit.id === id;
  const target =
    opened && edit.item
      ? groups.find((g) => g.items.some((item) => item.id === edit.item))
      : groups.find((g) => g.items.length);
  const candidates = opened && target ? target.items.slice(0, 20).map(describe) : [];
  const selected = opened && edit.item ? target?.items.find((item) => item.id === edit.item) : undefined;
  const entry = (item: string): MenuEntry[] =>
    available
      ? [
          {
            type: 'item',
            icon: <SlidersHorizontal />,
            label: m.feeds_tune_feedback(),
            disabled: busy,
            onSelect: () => setEdit({ key: session.key, id, item }),
          },
        ]
      : [];
  return {
    groups: ranked,
    active,
    hidden,
    visibleIds(items: T[]) {
      return (
        active
          ? rankPage(items, describe, rule, session.learned.get(bucket(rule)), undefined, { manual: !!manual }).items
          : items
      ).map((item) => item.id);
    },
    entry,
    learn(item: T) {
      if (!available || busy || rule.learning === 'off') return;
      const key = bucket(rule);
      const interests = session.learned.get(key) ?? new Map<string, number>();
      learn(interests, describe(item));
      session.learned.set(key, interests);
    },
    button: available && (
      <>
        <Button
          type="button"
          size="sm"
          variant={active ? 'secondary' : 'ghost'}
          className="ui-control"
          disabled={busy}
          onClick={() => setEdit({ key: session.key, id })}
        >
          <SlidersHorizontal aria-hidden />
          {temporary ? m.feeds_tune_temporary() : active ? m.feeds_tune_active() : m.feeds_tune_open()}
        </Button>
        {opened && (!edit.item || selected) && (
          <TuneFeed
            key={id}
            rule={rule}
            temporary={!!temporary}
            items={candidates}
            previous={target ? preceding.get(target) : undefined}
            initialOrder={!selected && target?.items[0] ? orders?.get(target.items[0]) : undefined}
            selected={selected && describe(selected)}
            home={home}
            busy={busy}
            close={() => setEdit(undefined)}
            interests={(draft) => session.learned.get(bucket(draft))}
            clearLearning={(draft) => {
              session.learned.delete(bucket(draft));
              session.observed = new WeakMap();
              invalidate((n) => n + 1);
            }}
            apply={(once, order, nextId, committed) => {
              if (once) session.temporary.set(id, once);
              else if (!nextId) session.temporary.delete(id);
              const row = target?.items[0];
              // The exact order belongs to this response. Never keep a page alive for its model result.
              const destination = nextId ?? id;
              if (order.length && row) session.orders.set(destination, new WeakMap<Row, string[]>([[row, order]]));
              else session.orders.delete(destination);
              setEdit(undefined);
              if (nextId) home?.select(nextId);
              else onApply(discoveryFocus(once ?? committed ?? saved ?? defaults(id)));
            }}
          />
        )}
      </>
    ),
  };
}
