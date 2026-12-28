import type { FicItem } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ArrowRight, BookmarkPlus, ChevronRight } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../search/visited-pages';
import { FicCardStatus } from './community';
import { ficCopy } from './copy';
import { discoveryLabels } from './discovery/copy';
import { useScan } from './discovery/scan';
import { Status } from './discovery/status';
import { ficEntryCopy } from './entry-copy';
import { currentFicReading, ficReadiness, ficStatus } from './model';
import { FicChoice, formatFicPoint } from './point';
import { readCopy } from './read-copy';
import { SavedRecommendations } from './saved-recommendations';
import { FicDestination } from './source-notice';
import { QuickProgress } from './quick-progress';
import { covered, emptyToday, nextToday, sections, todayCards } from './today';
import { control, useFic } from './visit';

type Start = { add: () => void; ask: () => void };

function Empty({ add, ask }: Start) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  return (
    <section className="max-w-prose space-y-4 pt-2">
      <h2 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">{copy.start}</h2>
      <p className="text-base leading-relaxed text-muted-foreground">{copy.intro}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" className={control} onClick={add}>
          <BookmarkPlus className="size-4" aria-hidden />
          {text.add}
        </Button>
        <Button type="button" className={control} variant="outline" onClick={ask}>
          {copy.ask}
        </Button>
      </div>
    </section>
  );
}

const todayRequest = { initial: emptyToday, reduce: nextToday };

function Current({ item }: { item: FicItem }) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const { open, refresh } = useFic();
  const [editing, edit] = useState(false);
  const chapter = currentFicReading(item)?.chapter;
  const current =
    chapter !== undefined
      ? text.chapter +
        ' ' +
        chapter.toLocaleString(locale) +
        (item.chapters ? ' / ' + item.chapters.toLocaleString(locale) : '')
      : text[ficStatus(item)];
  const action = !editing && (
    <Button variant={item.source ? 'outline' : 'default'} className={control} type="button" onClick={() => edit(true)}>
      {copy.progress}
    </Button>
  );
  return (
    <div className="min-w-0 space-y-3 pb-2">
      <div className="space-y-1">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
          <button
            type="button"
            className="ui-control min-w-0 text-start text-xl font-semibold tracking-tight wrap-anywhere hover:underline sm:text-2xl"
            onClick={() => open(item)}
          >
            <bdi>{item.label}</bdi>
          </button>
          <span className="text-sm font-medium tabular-nums">{current}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          <bdi>{[item.author, item.version].filter(Boolean).join(' · ')}</bdi>
        </p>
      </div>
      {chapter !== undefined && item.chapters && chapter <= item.chapters && (
        <Progress
          aria-label={current}
          value={(chapter * 100) / item.chapters}
          className="[&>[data-slot=progress-track]]:h-1"
        />
      )}
      {item.reason && (
        <p className="max-w-prose leading-relaxed" dir="auto">
          {item.reason}
        </p>
      )}
      {item.source ? (
        <FicDestination source={item.source} primary>
          {action}
        </FicDestination>
      ) : (
        action
      )}
      {editing && (
        <QuickProgress
          item={item}
          close={() => edit(false)}
          updated={() => {
            edit(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}

export function TodayPage({ add, ask, all }: { all: () => void } & Start) {
  const { shelf, refresh, active, viewer, savedShelf } = useFic();
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const scan = useScan(shelf, todayRequest);
  const pass = scan.pass;
  if (pass?.status === 'done' && !pass.scanned) return <Empty add={add} ask={ask} />;
  const group = pass?.value;
  const cards = todayCards(active && group ? group : emptyToday);
  return (
    <>
      {group &&
        sections.map(
          (section) =>
            group[section].length > 0 && (
              <section key={section} className="min-w-0 space-y-1">
                <h2 className="text-base font-semibold tracking-tight">{copy[section]}</h2>
                <Rows items={group[section]} cards={cards} primary={section === 'keepReading'} />
              </section>
            ),
        )}
      {pass?.status !== 'done' && <Status scan={scan} t={discoveryLabels(locale)} restart={refresh} />}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className={control} onClick={add}>
          <BookmarkPlus className="size-4" aria-hidden />
          {text.add}
        </Button>
        <Button type="button" variant="ghost" className={control} onClick={ask}>
          {copy.ask}
        </Button>
        {viewer && (
          <Button type="button" variant="ghost" className={control} onClick={savedShelf}>
            {copy.groups}
          </Button>
        )}
        <Button type="button" variant="ghost" className={control} onClick={all}>
          {copy.all}
          <ArrowRight className="size-4" aria-hidden />
        </Button>
      </div>
    </>
  );
}

function identity(item: FicItem) {
  if (covered(item))
    return [item.waiting?.version, item.waiting?.unit, item.waiting?.chapter, item.createdAt.slice(0, 10)];
  return [item.label, item.author, item.version];
}

function Rows({ items, cards, primary }: { items: FicItem[]; cards?: Map<string, string[]>; primary?: boolean }) {
  const { open, openPost, viewer, shelf } = useFic();
  const locale = getLocale();
  const text = ficCopy[locale];
  const peers = identityPeers(items, (item) => item.id, identity);
  return (
    <ul className="min-w-0 divide-y border-y">
      {items.map((item, i) => {
        const status = ficStatus(item);
        const last = currentFicReading(item);
        const shield = covered(item);
        const label = shield ? formatFicPoint(item.waiting!, locale) : item.label;
        const top = !!primary && i === 0;
        const postIds = cards?.get(item.id);
        const chapter = last?.chapter;
        const progress =
          chapter === undefined
            ? undefined
            : text.chapter +
              ' ' +
              chapter.toLocaleString(locale) +
              (item.chapters ? ' / ' + item.chapters.toLocaleString(locale) : '');
        const meta = shield
          ? [
              text[ficReadiness(item)],
              item.canon && formatFicPoint(item.canon, locale),
              new Date(item.createdAt).toLocaleDateString(locale),
            ]
          : [text[status], progress, item.version, item.author];
        return (
          <li key={item.id} className="min-w-0 py-2">
            {top ? (
              <Current item={item} />
            ) : (
              <div className="relative flex min-w-0 items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                    <button
                      type="button"
                      className="min-w-0 text-start text-base font-medium wrap-anywhere after:absolute after:inset-0 hover:underline"
                      onClick={() => open(item)}
                    >
                      <bdi>{label}</bdi>
                    </button>
                    {peers.has(item.id) && (
                      <span className="relative">
                        <ResourceIdentifier value={item.id} label={text.label} peers={peers.get(item.id)} />
                      </span>
                    )}
                  </div>
                  <p className="leading-6 text-muted-foreground">
                    <bdi>{meta.filter(Boolean).join(' · ')}</bdi>
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </div>
            )}
            {viewer &&
              postIds?.map((postId) => (
                <div key={postId} className="min-w-0 pt-1">
                  <FicCardStatus
                    viewer={viewer}
                    postId={postId}
                    canon={item.canon}
                    isCurrent={shelf.isCurrent}
                    onOpen={(id) => openPost(id, item.id)}
                  />
                </div>
              ))}
          </li>
        );
      })}
    </ul>
  );
}

const filters = ['all', 'later', 'reading', 'paused', 'finished', 'dropped', 'groups', 'held'] as const;
type Filter = (typeof filters)[number];

export function ShelfPage({ add, transfer, saved }: { add: () => void; transfer: () => void; saved: boolean }) {
  const { shelf, viewer, active } = useFic();
  const locale = getLocale();
  const menu = ficEntryCopy[locale];
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const [filter, setFilter] = useState<Filter>(saved && viewer ? 'groups' : 'all');
  const start = () => ({ cursor: undefined as string | undefined, trail: startTrail(undefined) });
  const [visit, move] = useState(start);
  const { cursor, trail } = visit;
  const heading = useRef<HTMLDivElement>(null);
  const request = useMemo(
    () => ({
      first: cursor,
      initial: [] as FicItem[],
      reduce: (_: FicItem[], rows: FicItem[]) =>
        rows.filter((item) => filter === 'all' || (filter === 'held' ? covered(item) : ficStatus(item) === filter)),
      enough: (rows: FicItem[]) => rows.length > 0,
    }),
    [cursor, filter, visit],
  );
  const scan = useScan(shelf, filter === 'groups' ? undefined : request);
  const page = scan.pass;
  return (
    <>
      <div ref={heading} tabIndex={-1} className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <FicChoice
          label={menu.shelf}
          value={filter}
          onChange={(value) => {
            setFilter(value);
            move(start());
          }}
          options={filters
            .filter((value) => viewer || value !== 'groups')
            .map((value) => ({
              value,
              label: value === 'all' || value === 'groups' || value === 'held' ? copy[value] : text[value],
            }))}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" className={control} onClick={add}>
            <BookmarkPlus className="size-4" aria-hidden />
            {text.add}
          </Button>
          <Button type="button" variant="outline" className={control} onClick={transfer}>
            {menu.transfer}
          </Button>
        </div>
      </div>
      {filter === 'groups' && viewer ? (
        <SavedRecommendations viewer={viewer} active={active} />
      ) : page?.status === 'done' ? (
        <>
          {page.value.length ? <Rows items={page.value} /> : <p>{text.noItems}</p>}
          <VisitedPageNavigation
            current={cursor}
            offered={page.cursor}
            section={menu.shelf}
            trail={trail}
            locale={locale}
            onSelect={(target, movement) => {
              if (!shelf.isCurrent()) return;
              move({ cursor: target, trail: advanceTrail(trail, cursor, target, movement) });
              heading.current?.focus();
            }}
          />
        </>
      ) : (
        <Status scan={scan} t={discoveryLabels(locale)} restart={() => move(start())} />
      )}
    </>
  );
}
