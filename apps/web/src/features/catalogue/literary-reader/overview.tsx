import { useEffect, useRef, useState, type RefObject, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import type { Item, OverviewValue } from '../../pages/overview-context';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { captureSeriesVolume } from '../../../search/search-window/result-return';
import { cn } from '@rezics/ui/utils';
import { useLiteraryVisitLocation } from '../literary-visit/location';
import { literaryFocusId } from '../literary-visit/navigation';
import type { SelectedContext } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { literaryAddress, literaryDestination } from './navigation';
import { literaryStyle } from './style';
import { formatCount } from '../../count';
import type { ViewTab } from '../../pages/views';

export function useRelatedBookOpen(
  reader: string | null | undefined,
  scope: 'book-relations' | 'book-directory' | 'series-overview' = 'book-relations',
) {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLElement>) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    const key = link?.closest('[role="listitem"],li,[data-slot="book-related-works"] h2')?.id;
    if (!router || !link || !key) return;
    const remembered = rememberHistoryReturnFocus(router, scope, event, reader ?? undefined, { link, key });
    if (remembered && scope === 'series-overview') captureSeriesVolume(router, link);
  };
}

/** A title may be shared by several works. Restore the disclosed statement and target together. */
export function relatedBookVisit(
  value: OverviewValue,
  item: Pick<Item, 'statement' | 'gated' | 'label' | 'id'>,
  directory?: { node: string; cursor?: string | undefined },
) {
  if (!value.subject || !item.statement || item.gated || !item.label.text) return;
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const focus = `related:${item.statement}:${item.id}`;
  const back = literaryAddress({
    id: value.subject,
    label: value.subjectLabel ?? '',
    locale: value.locale,
    view: directory ? 'relations' : 'overview',
    ...(directory?.cursor ? { continuation: { node: directory.node, cursor: directory.cursor } } : {}),
    realm,
    context: value.context,
    focus,
  });
  return {
    href: literaryDestination(item.id, item.label.text, value.locale, back, realm, value.context),
    rowId: literaryFocusId(focus),
  };
}

/** The introduction and biography can arrive after the shelf. Hold the return position only until fresh input. */
function keepOverviewPosition(section: HTMLElement) {
  const target = document.activeElement;
  const main = section.closest('main');
  if (!main || !target || !section.contains(target) || typeof ResizeObserver === 'undefined') return;
  const top = target.getBoundingClientRect().top;
  const input = new AbortController();
  const observer = new ResizeObserver(() => {
    if (document.activeElement !== target || !target.isConnected) return stop();
    const delta = target.getBoundingClientRect().top - top;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' });
  });
  function stop() {
    observer.disconnect();
    input.abort();
  }
  observer.observe(main);
  for (const type of ['keydown', 'pointerdown', 'wheel'])
    document.addEventListener(type, stop, { capture: true, passive: true, signal: input.signal });
  target.addEventListener('blur', stop, { signal: input.signal });
  return stop;
}

/** Restore only a current disclosed link from this reading. */
export function LiteraryOverviewFocus({
  restoreCredit,
  returnToReading,
  preferencesPending,
  series,
  reader,
  subject,
  label,
  locale,
  context,
  source,
}: {
  subject: string;
  label: string;
  locale: string;
  context?: SelectedContext | null | undefined;
  source: object;
  returnToReading: boolean;
  preferencesPending: boolean;
  series: boolean;
  reader: string | undefined;
  restoreCredit: RefObject<((id: string) => boolean) | null>;
}) {
  const visit = useLiteraryVisitLocation();
  const heading = useRef<HTMLSpanElement>(null);
  const returnedEdition = useRef<string | undefined>(undefined);
  const requestedFocus = !visit.invalid ? visit.focus : undefined;
  const contextMatches = !visit.hasContext || visit.context === context?.id;
  const router = useRouter({ warn: false });
  // The first personal preferences can replace a conservative preview. Wait for its durable links.
  const [missingFocus, setMissingFocus] = useState(false);
  useEffect(() => {
    if (!returnToReading) returnedEdition.current = undefined;
    if (series || requestedFocus?.startsWith('related:') || !requestedFocus) {
      if (preferencesPending) return;
      let release: (() => void) | undefined;
      const frame = requestAnimationFrame(() => {
        const main = heading.current?.closest('main');
        const section = main?.querySelector<HTMLElement>(
          series
            ? '[data-slot="literary-series-preview"]'
            : '[data-slot="reading-overview-sections"] :is([data-slot="book-related-works"],[data-slot="relation-groups"])',
        );
        // A Back step takes precedence over an older explicit return in this history entry.
        const findLink = (id: string) => {
          const row = document.getElementById(id);
          return row && section?.contains(row)
            ? (row.querySelector<HTMLAnchorElement>('a[href]') ?? undefined)
            : undefined;
        };
        if (
          section &&
          router &&
          restoreHistoryReturnFocus(router, series ? 'series-overview' : 'book-relations', section, reader, findLink)
        ) {
          release = keepOverviewPosition(section);
          return;
        }
        if (!requestedFocus) {
          setMissingFocus(false);
          if (!returnToReading || returnedEdition.current === subject || !contextMatches || visit.invalid) return;
          returnedEdition.current = subject;
          if (document.activeElement !== document.body && document.activeElement?.id !== 'main-content') return;
          // A private reading action may still be loading. Orient once and never chase it after the reader moves.
          const action = main?.querySelector<HTMLAnchorElement>('a[data-book-action="read"]');
          const target = action?.getClientRects().length
            ? action
            : main?.querySelector<HTMLElement>('h1#subject-heading');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'center', behavior: 'instant' });
          return;
        }
        const link = contextMatches ? findLink(literaryFocusId(requestedFocus)) : undefined;
        setMissingFocus(!link);
        if (document.activeElement === document.body || document.activeElement?.id === 'main-content') {
          (link ?? heading.current)?.focus();
          if (section && link) release = keepOverviewPosition(section);
        }
      });
      return () => {
        cancelAnimationFrame(frame);
        release?.();
      };
    }
    const id = literaryFocusId(requestedFocus);
    const row = contextMatches ? document.getElementById(id) : null;
    const target = row?.closest('[data-slot="edition-translator-credit"]') ? row : null;
    if (
      !target &&
      contextMatches &&
      requestedFocus.startsWith('direct:schema:translator:') &&
      document.activeElement === document.body &&
      restoreCredit.current?.(id)
    ) {
      setMissingFocus(false);
      return;
    }
    setMissingFocus(!target);
    if (document.activeElement === document.body) (target ?? heading.current)?.focus();
  }, [
    requestedFocus,
    returnToReading,
    contextMatches,
    visit.invalid,
    subject,
    source,
    restoreCredit,
    series,
    preferencesPending,
    router,
    reader,
  ]);
  const o = { locale: locale as never };
  return (
    <>
      <span id="literary-reader" className="sr-only">
        <span id="literary-reader-title" role="group" aria-label={label} ref={heading} tabIndex={-1} />
      </span>
      {requestedFocus && missingFocus && (
        <p role="status" className={literaryStyle.muted}>
          {series ? m.literary_series_missing({}, o) : m.literary_visit_currentness({}, o)}
        </p>
      )}
    </>
  );
}

/** Fresh destinations deliberately omit preview node/cursor: the full view owns its native plan. */
export function LiteraryOverviewDestinations({
  subject,
  label,
  locale,
  views,
  series = false,
  context,
  realm,
}: {
  subject: string;
  label: string;
  locale: string;
  views: readonly ViewTab[];
  series?: boolean;
  context?: SelectedContext | null | undefined;
  realm?: string | undefined;
}) {
  const o = { locale: locale as never };
  const destinations = [
    { view: 'contents', title: series ? m.book_contents_published_volumes({}, o) : m.subject_contents({}, o) },
    { view: 'editions', title: m.subject_editions({}, o) },
    { view: 'relations', title: m.subject_relations({}, o) },
  ].flatMap((destination) => {
    const tab = views.find(({ view }) => view === destination.view);
    return tab ? [{ ...destination, count: formatCount(tab.count, locale) }] : [];
  });
  if (!destinations.length) return null;
  return (
    <nav
      data-slot="literary-overview-destinations"
      aria-label={m.literary_reader_explore({}, o)}
      className={literaryStyle.separator}
    >
      <h2 className={literaryStyle.heading}>{m.literary_reader_explore({}, o)}</h2>
      <ul className="divide-y divide-border">
        {destinations.map(({ view, title, count }) => (
          <li key={view}>
            <a
              className={cn(literaryStyle.link, 'w-full justify-between gap-4')}
              href={literaryAddress({ id: subject, label, locale, view, realm, context }).replace(
                /#literary-reader$/,
                view === 'relations' ? '' : '#literary-reader',
              )}
            >
              <span className="min-w-0 flex-1">{title}</span>
              {count && <span className="text-muted-foreground tabular-nums">{count}</span>}
              <span aria-hidden="true">→</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

import type { Subject, Related } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import { literarySelected } from './model';
import { LiteraryFacts } from './facts';
import { LiteraryStatus } from './sections';

/** The generic About renders admitted facts while this region reports release-dependent gaps. */
export function LiteraryOverviewGaps({
  work,
  related,
  catalogue,
  reader,
  locale,
}: {
  work: Subject;
  related: Related;
  catalogue: SubjectPageData['catalogue'];
  reader: Reader;
  locale: string;
}) {
  if (!catalogue) return null;
  if (catalogue.type !== work.type || catalogue.state === 'unavailable')
    return <LiteraryStatus state="unavailable" locale={locale} />;
  if (catalogue.state === 'unsupported') return <LiteraryStatus state="unsupported" locale={locale} />;
  const { definitions, directions, digest } = catalogue;
  if (!definitions) return <LiteraryStatus state="unavailable" locale={locale} />;
  const properties = ['schema:wordCount', 'schema:exampleOfWork'].filter(
    (property) => !literarySelected(work, property, reader).length,
  );
  return (
    <LiteraryFacts
      work={work}
      related={related}
      definitions={definitions}
      directions={directions}
      digest={digest}
      reader={reader}
      locale={locale}
      view="overview"
      properties={properties}
      returnToFor={() => ''}
      linkFor={() =>
        ({ href, ...props }) => <a href={href} {...props} />}
      currentFocus={undefined}
    />
  );
}
