import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { languageName } from '../subject/language';
import { manuscriptDraftLink } from './book-toc';
import { hostedBookDocument } from './hosted-contract';
import type { HostedPublicationPointVisit, PublicationPointState } from './hosted-publication-point';
import { ReaderChapter } from './hosted-release-reader-link-action';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { ResourceIdentifier } from '../resource-identifier';
import { comparisonCopy } from './release-comparison-copy';
import { ManuscriptOverview, initialOverview } from './manuscript-overview';
import { overviewCopy } from './manuscript-overview-copy';
import {
  chapter,
  Changed,
  Denied,
  ReleaseComparison,
  TranslationComparison,
  type ComparisonRow,
  type Placement,
} from './release-comparison';

type Props = {
  startOverview?: boolean;
  visit: HostedPublicationPointVisit;
  state: Extract<PublicationPointState, { kind: 'active' }>;
  locale: Locale;
  open: boolean;
  show: (value: boolean) => void;
};
const pageSize = 10;
const filters = [
  'differences',
  'all',
  'added',
  'missing',
  'changed',
  'moved',
  'renamed',
  'privateEdit',
  'languages',
  'unknown',
] as const;
const control = 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere';

function Translations({ data, locale }: { data: TranslationComparison; locale: Locale }) {
  const copy = comparisonCopy(locale);
  const languages = new Set([...data.draft.rows.keys(), ...data.release.rows.keys()]);
  if (!data.complete)
    return (
      <p role="status">
        {copy.translations} · {copy.unknown}
      </p>
    );
  if (!languages.size) return <p role="status">{copy.noTranslations}</p>;
  return (
    <ul className="border-s-2 ps-3" aria-label={copy.translations}>
      {Array.from(languages, (code) => {
        const a = data.draft.rows.get(code),
          b = data.release.rows.get(code);
        const label = !a ? copy.missing : !b ? copy.added : data.matches(code) ? copy.matching : copy.different;
        return (
          <li key={code}>
            <strong>
              {languageName(code, locale) ?? code} ({code})
            </strong>{' '}
            · {label}
          </li>
        );
      })}
    </ul>
  );
}

export function ReleaseComparisonView({ visit, state, locale, open, show, startOverview = false }: Props) {
  const copy = comparisonCopy(locale);
  const desk = overviewCopy(locale);
  const [overview, setOverview] = useState(startOverview);
  const [position, setPosition] = useState(initialOverview);
  const options = { locale };
  const [audit] = useState(() => new ReleaseComparison(visit, state, locale));
  const [status, setStatus] = useState<'ready' | 'busy' | 'failed' | 'changed' | 'denied'>('ready');
  const [filter, setFilter] = useState<(typeof filters)[number]>('differences');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [translations, setTranslations] = useState<{ id: string; data: TranslationComparison }>();
  const request = useRef<AbortController | null>(null);
  const [selected, setSelected] = useState<string>();
  const restore = useRef<HTMLButtonElement | null>(null);
  const returning = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const top = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLParagraphElement>(null);
  const busy = status === 'busy';
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
    },
    [],
  );
  function focus(node: HTMLElement | null) {
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'center' });
  }
  useLayoutEffect(() => {
    if (!open || !returning.current || busy) return;
    returning.current = false;
    focus(status === 'ready' && restore.current ? restore.current : heading.current);
  }, [busy, open, status]);
  async function run(action: (signal: AbortSignal) => Promise<void>, done?: () => void) {
    if (request.current || !visit.isCurrent()) return;
    const current = new AbortController();
    request.current = current;
    setStatus('busy');
    try {
      await action(current.signal);
      if (current.signal.aborted || !visit.isCurrent()) return;
      setStatus('ready');
      done?.();
    } catch (error) {
      if (current.signal.aborted || !visit.isCurrent()) return;
      setStatus(error instanceof Changed ? 'changed' : error instanceof Denied ? 'denied' : 'failed');
      if (!returning.current) requestAnimationFrame(() => focus(heading.current));
    } finally {
      if (request.current === current) request.current = null;
    }
  }
  const scan = () => run((signal) => audit.scan(signal));
  // Only the explicit manuscript link starts a scan on entry. Returning from
  // individual review keeps the same filtered list and rechecks the owner.
  const startScan = useEffectEvent(() => {
    if (!audit.complete && status !== 'failed') void scan();
  });
  useEffect(() => {
    if (startOverview && open) startScan();
  }, [startOverview, open]);
  function review(row: ComparisonRow) {
    setSelected(row.id);
    void run(
      async (signal) => {
        await audit.verify(signal);
        await visit.selectComparison(row, state.observation, signal);
      },
      () => show(false),
    );
  }
  const blocked = status === 'changed' || status === 'denied';
  if (!open)
    return state.phase === 'idle' || state.phase === 'rejected' ? (
      <Button
        type="button"
        variant="outline"
        ref={top}
        className={control + ' w-fit'}
        onClick={() => {
          returning.current = true;
          show(true);
          if (audit.complete && !blocked)
            void run(async (s) => {
              await audit.verify(s);
              await audit.admit(s);
            });
          else if (!blocked) void scan();
        }}
      >
        {overview ? desk.back : audit.complete ? copy.back : copy.compare}
      </Button>
    ) : null;
  if (overview)
    return (
      <ManuscriptOverview
        audit={audit}
        status={status}
        position={position}
        setPosition={setPosition}
        heading={heading}
        review={review}
        restore={restore}
        selected={selected}
        scan={scan}
        run={run}
        compare={() => {
          setOverview(false);
          requestAnimationFrame(() => focus(heading.current));
        }}
      />
    );
  const count = (n: number) => n.toLocaleString(locale);
  const matches = (placement?: Placement) =>
    placement &&
    (String(placement.number) === query.trim() ||
      (placement.item.availability === 'available' &&
        placement.item.title.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale))));
  const found = audit.rows.filter(
    (row) =>
      (!query.trim() || matches(row.draft) || matches(row.release)) &&
      (filter === 'all' || (filter === 'differences' ? row.differences.length : row.differences.includes(filter))),
  );
  const counts = new Map<string, number>();
  for (const row of audit.rows) {
    if (row.differences.length) counts.set('differences', (counts.get('differences') ?? 0) + 1);
    for (const key of row.differences) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const start = page * pageSize;
  const jump = (offset: number) => {
    setPage(page + offset);
    requestAnimationFrame(() => focus(results.current));
  };
  const reader = visit.readerLink.snapshot();
  return (
    <section className="studio-stack" aria-label={copy.compare}>
      <div className="studio-section-heading">
        <h2 tabIndex={-1} ref={heading}>
          {copy.compare}
        </h2>
        <Button
          type="button"
          variant="outline"
          className={control}
          onClick={() => {
            request.current?.abort();
            request.current = null;
            if (busy) setStatus('ready');
            if (startOverview) setOverview(true);
            else show(false);
            requestAnimationFrame(() => focus(startOverview ? heading.current : top.current));
          }}
        >
          {startOverview ? desk.back : copy.close}
        </Button>
      </div>
      {blocked ? (
        <p role="alert">{status === 'changed' ? copy.stale : m.studio_draft_point_ended({}, options)}</p>
      ) : (
        <>
          <p className="studio-help flex flex-wrap gap-x-4 tabular-nums">
            <span>
              {copy.draft} · {count(audit.draft.rows.size)}
            </span>
            <span>
              {copy.release} · {count(audit.release.rows.size)}
            </span>
            <span>
              {copy.documents} · {count(audit.documents.rows.size)}
            </span>
          </p>
          {busy ? <p role="status">{m.studio_draft_point_loading({}, options)}</p> : null}
          {status === 'failed' ? (
            <p role="alert">{audit.complete ? copy.unknown : copy[audit.reading] + ' · ' + copy.unknown}</p>
          ) : null}
          {!audit.complete ? (
            <>
              <p>{copy.partial}</p>
              <Button className={control + ' w-fit'} type="button" disabled={busy} onClick={() => void scan()}>
                {status === 'failed' ? m.studio_workspace_retry({}, options) : copy.more}
              </Button>
            </>
          ) : (
            <>
              <p className="studio-help">
                {copy.scope} {!reader ? copy.readerUnavailable : null}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  className="min-h-11 min-w-0 rounded-md border bg-background px-3"
                  aria-label={copy.differences}
                  value={filter}
                  onChange={(event) => {
                    setFilter(event.target.value as typeof filter);
                    setPage(0);
                  }}
                >
                  {filters.map((key) => (
                    <option key={key} value={key}>
                      {copy[key]} ({count(key === 'all' ? audit.rows.length : (counts.get(key) ?? 0))})
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  className="min-h-11 min-w-0 rounded-md border bg-background px-3"
                  aria-label={copy.find}
                  placeholder={copy.find}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(0);
                  }}
                />
              </div>
              <p ref={results} role="status" tabIndex={-1} className="studio-help tabular-nums">
                {found.length
                  ? count(start + 1) +
                    '–' +
                    count(Math.min(start + pageSize, found.length)) +
                    ' / ' +
                    count(found.length)
                  : m.search_no_results({}, options)}
              </p>
              <ol className="divide-y">
                {found.slice(start, start + pageSize).map((row) => {
                  const { draft, release, saved, operation, id } = row;
                  const left = chapter(draft),
                    right = chapter(release);
                  const title = (p?: Placement) =>
                    p?.item.availability === 'available' ? p.item.title : releaseSelectionCopy[locale].unavailable;
                  const translated = translations?.id === id ? translations.data : undefined;
                  const name = title(draft ?? release);
                  return (
                    <li key={id} className="grid min-w-0 gap-2 py-4 wrap-anywhere sm:grid-cols-[1fr_auto]">
                      <div className="min-w-0">
                        <h3 className="font-semibold">
                          <bdi>{name}</bdi>
                        </h3>
                        <p className="studio-help">
                          {draft && (
                            <>
                              {copy.draft} #{count(draft.number)} {left?.selectedLanguage}
                            </>
                          )}
                          {draft && release ? ' · ' : null}
                          {release && (
                            <>
                              {copy.release} #{count(release.number)} {right?.selectedLanguage}{' '}
                              {title(release) !== name && (
                                <>
                                  {' '}
                                  · <bdi>{title(release)}</bdi>
                                </>
                              )}
                            </>
                          )}
                        </p>
                        <p>
                          {row.differences.length ? row.differences.map((d) => copy[d]).join(' · ') : copy.matching}
                        </p>
                        {row.peer && <p className="studio-help">{copy.reuse.replace('{n}', count(row.peer))}</p>}
                        <div className="studio-help">
                          <ResourceIdentifier
                            label={m.studio_draft_point_occurrence({}, options)}
                            value={id}
                            locale={locale}
                          />
                        </div>
                      </div>
                      <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-1 sm:max-w-xs sm:flex-col sm:items-end">
                        {operation && (
                          <Button
                            type="button"
                            className={control}
                            variant="outline"
                            disabled={busy}
                            ref={selected === id ? restore : undefined}
                            onClick={() => review(row)}
                          >
                            {copy[operation]}
                            <span className="sr-only">
                              {' '}
                              · {name} #{draft?.number}
                            </span>
                          </Button>
                        )}
                        {saved && row.differences.includes('privateEdit') ? (
                          <a
                            className="studio-skip min-h-11"
                            href={localizeHref(
                              manuscriptDraftLink(visit.editorHref, saved.documentId, {
                                occurrenceId: id,
                                revisionId: state.owner.headRevisionId,
                              }).href,
                              options,
                            )}
                            target="_blank"
                            rel="noopener"
                          >
                            {copy.open}
                            <span className="sr-only"> · {m.books_catalogue_new_tab({}, options)}</span>
                          </a>
                        ) : null}
                        {reader && right ? (
                          <ReaderChapter
                            address={reader}
                            locale={locale}
                            row
                            position={release?.number}
                            chapter={{
                              occurrenceId: id,
                              title: right.title,
                              document: hostedBookDocument(right.target),
                              ...(right.selectedLanguage ? { bodyLanguage: right.selectedLanguage } : {}),
                            }}
                          />
                        ) : null}
                      </div>
                      {left && right ? (
                        <div className="sm:col-span-2">
                          <Button
                            variant="link"
                            type="button"
                            className={control + ' px-0'}
                            disabled={busy}
                            aria-expanded={!!translated}
                            onClick={() => {
                              if (translated?.complete) {
                                setTranslations(undefined);
                                return;
                              }
                              const data = translated ?? new TranslationComparison();
                              setTranslations({ id, data });
                              void run((signal) => data.load(audit, row, signal));
                            }}
                          >
                            {translated?.complete ? copy.close : translated ? copy.more : copy.translations}
                            <span className="sr-only">
                              {' '}
                              · {name} #{draft?.number}
                            </span>
                          </Button>
                          {translated ? <Translations data={translated} locale={locale} /> : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {found.length > pageSize ? (
                <div className="studio-action-row">
                  <Button variant="outline" className={control} type="button" disabled={!page} onClick={() => jump(-1)}>
                    {m.search_window_previous({}, options)}
                  </Button>
                  <Button
                    variant="outline"
                    className={control}
                    type="button"
                    disabled={start + pageSize >= found.length}
                    onClick={() => jump(1)}
                  >
                    {m.search_window_next({}, options)}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
      <Button
        type="button"
        variant="outline"
        className={control + ' w-fit'}
        disabled={busy}
        onClick={() => {
          if (!startOverview) show(false);
          void visit.refresh();
        }}
      >
        {m.studio_point_refresh({}, options)}
      </Button>
    </section>
  );
}
