import { useContext, useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import type { MenuEntry } from '@rezics/ui/menu';
import { m } from '../paraglide/messages.js';
import { SidebarContext } from '../shell/sidebar-controls';
import { defaults, isTuned, learn, rank, type Candidate, type Interests, type Tuning } from './tuning';
import { TuneFeed } from './tune-feed';

type Row = { id: string };
type Group<T> = { items: T[] };
type Session = {
  temporary: Map<string, Tuning>;
  learned: Map<string, Interests>;
};
const sessions = new WeakMap<object, Session>();
function sessionFor(owner: object) {
  let session = sessions.get(owner);
  if (!session) {
    session = { temporary: new Map(), learned: new Map() };
    sessions.set(owner, session);
  }
  return session;
}
function bucket(rule: Tuning) {
  return rule.learning === 'shared' ? 'shared' : rule.id;
}

export function useFeedTuning<T extends Row, G extends Group<T>>({
  id,
  groups,
  describe,
  enabled,
  busy,
  manual,
  onApply,
  home,
}: {
  id: string;
  groups: G[];
  describe: (item: T) => Candidate;
  enabled: boolean;
  busy: boolean;
  manual: boolean;
  onApply: () => void;
  home?: { stream: 'home' | 'following'; select: (id: string) => void } | undefined;
}) {
  const { settings, feedSession, pending, failed } = useContext(SidebarContext);
  const session = useMemo(() => (feedSession ? sessionFor(feedSession) : undefined), [feedSession]);
  const available = !!session && enabled && !pending && !failed;
  const [edit, setEdit] = useState<{ session: Session; id: string; item?: string }>();
  const [review, setReview] = useState<{ session: Session; id: string; row: Row; order: string[] }>();
  const [, invalidate] = useState(0);
  const temporary = available && session.temporary.get(id);
  const saved = settings.feedTuning?.find((rule) => rule.id === id);
  const rule = temporary || saved || defaults(id);
  const ordered = available && review?.session === session && review.id === id ? review : undefined;
  const active = available && (!!temporary || isTuned(rule) || !!ordered);
  const ranked =
    !active || manual
      ? groups
      : groups.map((group) => ({
          ...group,
          items: rank(
            group.items,
            describe,
            rule,
            session.learned.get(bucket(rule)),
            group.items[0] === ordered?.row ? ordered?.order : undefined,
          ),
        }));
  const opened = available && edit?.session === session && edit.id === id;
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
            label: m.feeds_tune_less_like(),
            disabled: busy,
            onSelect: () => setEdit({ session, id, item }),
          },
        ]
      : [];
  return {
    groups: ranked,
    active,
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
          onClick={() => setEdit({ session, id })}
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
            selected={selected && describe(selected)}
            home={home}
            busy={busy}
            close={() => setEdit(undefined)}
            interests={(draft) => session.learned.get(bucket(draft))}
            clearLearning={(draft) => {
              session.learned.delete(bucket(draft));
              invalidate((n) => n + 1);
            }}
            apply={(once, order, nextId) => {
              if (once) session.temporary.set(id, once);
              else if (!nextId) session.temporary.delete(id);
              const row = target?.items[0];
              setReview(order.length && row ? { session, id: nextId ?? id, row, order } : undefined);
              setEdit(undefined);
              onApply();
              if (nextId) home?.select(nextId);
            }}
          />
        )}
      </>
    ),
  };
}
