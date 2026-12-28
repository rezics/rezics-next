import type { FicDraft, FicItem } from '@rezics/operations/fic';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Locale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../../search/visited-pages';
import { readOriginalSubjectWindow } from '../../../subject/preview-lookup';
import { subjectHref } from '../../../subject/subject-href';
import type { FicShelf } from '../shelf';
import { discoveryLabels, type Labels } from './copy';
import type { FicOrigin } from './entry';
import { Filters, filterTerms } from './filters';
import { draftFromOrigin, findFic, initialFilter, type Filter, type Hit, type ReadingMatches } from './match';
import { useScan } from './scan';
import { Status } from './status';

type Props = {
  locale: Locale;
  visible?: boolean;
  shelf: FicShelf;
  origin?: FicOrigin | undefined;
  onOpen: (item: FicItem, notes?: ReadingMatches) => void;
  onAdd: (seed?: Partial<FicDraft>) => void;
};

function Origin({ t, locale, origin, remove }: { t: Labels; locale: Locale; origin: FicOrigin; remove: () => void }) {
  const id = 'subject' in origin ? origin.subject : origin.character;
  const [title, setTitle] = useState<string>();
  useEffect(() => {
    const read = new AbortController();
    void readOriginalSubjectWindow([id], null, read.signal)
      .then((result) => {
        if (!read.signal.aborted) setTitle(result.get(id)?.title);
      })
      .catch(() => {
        /* The exact link remains usable without a preview. */
      });
    return () => read.abort();
  }, [id, locale]);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      <span className="text-muted-foreground">{'subject' in origin ? t.original : t.identified}</span>
      <a
        target="_blank"
        className="ui-touch-target inline-flex items-center font-semibold text-destination hover:underline"
        href={subjectHref({ id, label: title ?? '' }, locale).href}
        rel="noreferrer"
      >
        <bdi>{title || t.openSubject}</bdi>
        <span className="sr-only"> · {t.opening}</span>
      </a>
      <ResourceIdentifier value={id} label={t.subjectId} locale={locale} />
      <Button className="ui-control-sm" variant="ghost" type="button" onClick={remove}>
        {t.removeFilter}
      </Button>
    </div>
  );
}

function Hits({
  t,
  rows,
  open,
  peers,
}: {
  t: Labels;
  rows: Hit[];
  open: Props['onOpen'];
  peers: ReturnType<typeof identityPeers>;
}) {
  if (!rows.length) return null;
  const heading = rows[0]!.result === 'match' ? t.matched : t.missing;
  return (
    <section className="space-y-1">
      <h3 className="font-semibold">
        {heading} · {rows.length}
      </h3>
      <ul className="divide-y border-y">
        {rows.map(({ item, reasons, notes }) => {
          const missing = reasons.filter((line) => line.unknown).map((line) => t[line.field]);
          const byReadingStatus = reasons.some((line) => line.field === 'readingStatus');
          const details = [
            item.fandom,
            item.language,
            item.completion && (byReadingStatus ? t.completion + ' · ' : '') + t[item.completion],
            item.words && t.words + ' ' + item.words,
          ].filter(Boolean);
          return (
            <li key={item.id} className="min-w-0 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <button
                  data-fic-return={item.id}
                  type="button"
                  className="ui-touch-target inline-flex min-w-0 items-center text-start text-base font-semibold text-destination hover:underline"
                  onClick={() => open(item, notes)}
                >
                  <bdi>{item.label}</bdi>
                </button>
                {peers.has(item.id) && (
                  <ResourceIdentifier value={item.id} peers={peers.get(item.id)} label={t.label} />
                )}
              </div>
              {(item.author || item.version) && (
                <p>
                  <bdi>{[item.author, item.version].filter(Boolean).join(' · ')}</bdi>
                </p>
              )}
              <p className="text-muted-foreground">
                <bdi>{details.join(' · ')}</bdi>
              </p>
              {missing.length > 0 && (
                <p className="pt-1 font-medium">
                  {t.unknownFact} · {[...new Set(missing)].join(' · ')}
                </p>
              )}
              {reasons.length > 0 && (
                <NativeDisclosure label={t.reasons}>
                  <ul className="space-y-2">
                    {reasons.map((line, i) => (
                      <li key={i} className="flex flex-wrap justify-between gap-x-2">
                        <span>
                          {line.mode && t[line.mode] + ' · '}
                          {t[line.field]}
                          {line.value && (
                            <>
                              {' '}
                              · <bdi>{line.value}</bdi>
                            </>
                          )}
                        </span>
                        <span className={line.unknown ? 'font-semibold' : 'text-muted-foreground'}>
                          {line.unknown ? t.unknownFact : t.matched}
                        </span>
                      </li>
                    ))}
                  </ul>
                </NativeDisclosure>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function FicDiscovery(props: Props) {
  return <SearchShelf key={JSON.stringify(props.origin)} {...props} />;
}

function SearchShelf({ locale, origin, shelf, onAdd, onOpen, visible }: Props) {
  const t = discoveryLabels(locale);
  const [text, setText] = useState('');
  const [filter, setFilter] = useState(() => initialFilter(origin));
  const [visit, setVisit] = useState(() => ({
    shelf,
    cursor: undefined as string | undefined,
    trail: startTrail(undefined),
  }));
  const { cursor, trail } = visit.shelf === shelf ? visit : { cursor: undefined, trail: startTrail(undefined) };
  const heading = useRef<HTMLDivElement>(null);
  const request = useMemo(
    () => ({
      first: cursor,
      initial: [] as Hit[],
      reduce: (_: Hit[], rows: FicItem[]) =>
        rows.flatMap((item) => {
          const evidence = findFic(item, filter);
          return evidence ? [{ item, ...evidence }] : [];
        }),
      enough: (value: Hit[]) => value.length > 0,
    }),
    [cursor, filter],
  );
  const scan = useScan(shelf, request, visible);
  const results = scan.pass?.status === 'done' ? scan.pass : undefined;
  const rows = results?.value ?? [];
  const peers = identityPeers(
    rows,
    ({ item }) => item.id,
    ({ item }) => [item.label],
  );
  function apply(next: Filter) {
    setFilter({ ...next });
    setText(next.text);
    setVisit({ shelf, cursor: undefined, trail: startTrail(undefined) });
    heading.current?.focus();
  }
  const terms = filterTerms(t, filter);
  return (
    <section className="min-w-0 space-y-4 text-sm wrap-anywhere">
      <div className="space-y-1">
        <p className="max-w-prose text-muted-foreground">{t.scope}</p>
        {filter.origin && (
          <Origin t={t} locale={locale} origin={filter.origin} remove={() => apply({ ...filter, origin: undefined })} />
        )}
      </div>
      <ListToolbar
        label={t.find}
        className="gap-2"
        scopeClassName="flex-1 basis-52"
        scope={
          <form
            className="flex min-w-0 flex-1 items-center gap-1"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              apply({ ...filter, text });
            }}
          >
            <Input
              className="ui-control min-w-0 flex-1 text-ellipsis"
              type="search"
              value={text}
              maxLength={200}
              placeholder={t.terms}
              aria-label={t.terms}
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit" className="ui-control" aria-label={t.search}>
              <Search aria-hidden />
              <span className="hidden sm:inline">{t.search}</span>
            </Button>
          </form>
        }
        filters={<Filters t={t} filter={{ ...filter, text }} apply={apply} />}
      />
      {(terms.length > 0 || filter.text) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            {[filter.text, ...terms].filter(Boolean).map((name, index) => (
              <li key={index}>
                <bdi>{name}</bdi>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            className="ui-control-sm"
            variant="outline"
            onClick={() => apply(initialFilter(filter.origin))}
          >
            {t.clear}
          </Button>
        </div>
      )}
      <div ref={heading} tabIndex={-1} className="scroll-mt-20 rounded-sm outline-none">
        <Status t={t} scan={scan} restart={() => apply(filter)} />
      </div>
      {results && (
        <>
          {!rows.length && <p className="max-w-prose">{!cursor && !results.scanned ? t.noItems : t.empty}</p>}
          {(['match', 'unknown'] as const).map((kind) => (
            <Hits
              key={kind}
              t={t}
              rows={rows.filter((row) => row.result === kind)}
              peers={peers}
              open={(item, notes) => {
                if (shelf.isCurrent()) onOpen(item, notes);
              }}
            />
          ))}
          <VisitedPageNavigation
            current={cursor}
            offered={results.cursor}
            section={t.find}
            trail={trail}
            locale={locale}
            onSelect={(target, move) => {
              if (!shelf.isCurrent()) return;
              setVisit({ shelf, cursor: target, trail: advanceTrail(trail, cursor, target, move) });
              heading.current?.focus();
            }}
          />
          {(!rows.length || filter.origin) && (
            <Button
              className="ui-control"
              variant="outline"
              type="button"
              onClick={() => {
                if (shelf.isCurrent()) onAdd(draftFromOrigin(filter.origin));
              }}
            >
              {t.add}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
