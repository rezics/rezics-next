import { useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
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
  otherHomeTopics,
  type Candidate,
  type Interests,
  type Tuning,
} from './tuning';
import { capCheckpoint, capHistory, rememberCaps } from './cap-history';
import { forgetLearning, learningKey, readingInterests, rememberLearning, type LearningHistory } from './learning';
import { TuneFeed } from './tune-feed';
import type { NewMix } from './navigation';

type Row = { id: string };
type Group<T> = { items: T[] };
type Session = {
  key: symbol;
  temporary: Map<string, Tuning>;
  learned: Map<string, Interests>;
  observed: LearningHistory;
  orders: Map<string, WeakMap<object, string[]>>;
};
const sessions = new WeakMap<object, Session>();
function sessionFor(owner: object) {
  let session = sessions.get(owner);
  if (!session) {
    session = { key: Symbol(), temporary: new Map(), learned: new Map(), observed: new Map(), orders: new Map() };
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
  response,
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
  response: (group: G) => object;
  onApply: (focus: string | undefined, reviewed: boolean) => void;
  home?: { stream: 'home' | 'following'; select: (id: string, created?: NewMix) => void } | undefined;
}) {
  const { settings, feedSession, pending, failed } = useContext(SidebarContext);
  const session = useMemo(() => (feedSession ? sessionFor(feedSession) : undefined), [feedSession]);
  const available = !!session && enabled && !pending && !failed;
  const [edit, setEdit] = useState<{
    key: symbol;
    id: string;
    item?: string;
    review?: boolean;
    reservation?: string;
    revision?: number;
  }>();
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
  const elsewhere = available && home?.stream === 'home' ? otherHomeTopics(settings, id, session.temporary) : [];
  const reserved = elsewhere.flatMap(({ phrases }) => phrases);
  const active =
    available &&
    (!!temporary || isTuned(rule) || reserved.length > 0 || (!!orders && groups.some((g) => orders.has(response(g)))));
  const limits = active && scope && rule.caps?.length ? JSON.stringify([scope, order, rule.caps]) : undefined;
  const input = manual ?? groups;
  let tail = limits && input[0] ? capHistory(limits, position(input[0]).cursor) : [];
  const checkpoints: ReturnType<typeof capCheckpoint>[] = [];
  const preceding = new Map<G, number[]>();
  const learning = active && rule.learning !== 'off' ? bucket(rule) : undefined;
  const keys = useMemo(
    () => new Map(learning ? groups.map((group) => [group, learningKey(scope, id, group.items)] as const) : []),
    [learning, groups, scope, id],
  );
  function interestsFor(draft: Tuning, key?: string) {
    if (!session || draft.learning === 'off') return;
    const source = bucket(draft);
    const current = session.learned.get(source);
    return key ? readingInterests(session.observed, key, source, current) : current;
  }
  const learned = new Map<string, Interests>();
  let hidden = 0;
  let affected: G | undefined;
  const ranked = !active
    ? input
    : input.map((group, index) => {
        const { cursor, next } = position(group);
        const base = groups[index]!;
        const batch = response(base);
        preceding.set(base, tail);
        if (limits && cursor) checkpoints.push(capCheckpoint(limits, cursor, tail));
        // An open can affect later batches. Keep the score inputs for an already visible batch stable.
        const key = keys.get(base);
        const interests = interestsFor(rule, key);
        if (key && interests) learned.set(key, interests);
        const page = rankPage(group.items, describe, rule, interests, orders?.get(batch), {
          previous: tail,
          reserved,
          manual: !!manual,
        });
        tail = page.tail;
        if (page.filtered || page.limited) affected ??= base;
        hidden += page.filtered + page.limited;
        if (limits && next) checkpoints.push(capCheckpoint(limits, next, tail));
        return { ...group, items: page.items };
      });
  useLayoutEffect(() => {
    if (session && learning) rememberLearning(session.observed, learning, learned);
    rememberCaps(checkpoints);
  });
  const opened = available && edit?.key === session.key && edit.id === id;
  // An overlap can return when this tab's trial ends. Open that saved phrase without ending the trial on Cancel.
  const reviewSaved =
    opened &&
    temporary &&
    edit.reservation &&
    !temporary.homeOnly?.includes(edit.reservation) &&
    saved?.homeOnly?.includes(edit.reservation)
      ? saved
      : undefined;
  const target =
    opened && edit.item
      ? groups.find((g) => g.items.some((item) => item.id === edit.item))
      : opened && edit.review && affected
        ? affected
        : groups.find((g) => g.items.length);
  const candidates = opened && target ? target.items.map(describe) : [];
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
  const hiddenLabel =
    hidden === 1 ? m.feeds_tune_hidden_one() : hidden ? m.feeds_tune_hidden({ count: hidden }) : undefined;
  const review = available && hiddenLabel && (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ui-control"
      disabled={busy}
      onClick={() => setEdit({ key: session.key, id, review: true })}
    >
      {m.feeds_tune_review()}
    </Button>
  );
  return {
    groups: ranked,
    active,
    hiddenLabel,
    review,
    hiddenNotice: hiddenLabel && (
      <div className="flex flex-wrap items-center gap-x-1 text-sm">
        <span role="status" className="text-muted-foreground">
          {hiddenLabel}
        </span>
        {review}
      </div>
    ),
    visibleIds(items: T[]) {
      return (
        active
          ? rankPage(items, describe, rule, interestsFor(rule, learning && learningKey(scope, id, items)), undefined, {
              manual: !!manual,
              reserved,
            }).items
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
        {opened && (
          <TuneFeed
            key={edit.revision ?? 0}
            review={!!edit.review}
            rule={reviewSaved ?? rule}
            trial={reviewSaved ? 'saved' : temporary ? 'active' : undefined}
            items={candidates}
            previous={!reviewSaved && target ? preceding.get(target) : undefined}
            initialOrder={!reviewSaved && !manual && target ? orders?.get(response(target)) : undefined}
            manual={!!manual}
            elsewhere={elsewhere}
            reservation={edit.reservation}
            editReservation={(owner, phrase) => {
              if (home?.stream !== 'home' || busy) return;
              // Reopen from the owner's own rule, including when returning from a draft copy.
              setEdit({ key: session.key, id: owner, reservation: phrase, revision: (edit.revision ?? 0) + 1 });
              if (owner !== id) home.select(owner);
            }}
            selected={selected && describe(selected)}
            missingItem={!!edit.item && !selected}
            home={home}
            busy={busy}
            close={() => setEdit(undefined)}
            interests={(draft) => interestsFor(draft, target && keys.get(target))}
            hasLearning={(draft) => !!session.learned.get(bucket(draft))?.size}
            clearLearning={(draft) => {
              session.learned.delete(bucket(draft));
              forgetLearning(session.observed, bucket(draft));
              invalidate((n) => n + 1);
            }}
            apply={(once, order, nextId, committed) => {
              if (once) session.temporary.set(id, once);
              else if (!nextId) session.temporary.delete(id);
              const batch = target && response(target);
              // The exact order belongs to this response. Never keep a page alive for its model result.
              const destination = nextId ?? id;
              if (order.length && batch)
                session.orders.set(destination, new WeakMap<object, string[]>([[batch, order]]));
              else session.orders.delete(destination);
              setEdit(undefined);
              const focus = discoveryFocus(once ?? committed ?? saved ?? defaults(id));
              if (nextId) home?.select(nextId, { focus, reviewed: !!order.length });
              else onApply(focus, !!order.length);
            }}
          />
        )}
      </>
    ),
  };
}
