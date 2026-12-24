import { useEffect, useRef, useState, type RefObject } from 'react';
import { useRouter } from '@tanstack/react-router';
import { restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { cn } from '@rezics/ui/utils';
import { useLiteraryVisitLocation } from '../literary-visit/location';
import { literaryFocusId } from '../literary-visit/navigation';
import type { SelectedContext } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { literaryAddress } from './navigation';
import { literaryStyle } from './style';
import { formatCount } from '../../count';
import type { ViewTab } from '../../pages/views';

/** Restore only a visible translator or the current membership link of the visited volume. */
export function LiteraryOverviewFocus({
  restoreCredit,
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
  preferencesPending: boolean;
  series: boolean;
  reader: string | undefined;
  restoreCredit: RefObject<((id: string) => boolean) | null>;
}) {
  const visit = useLiteraryVisitLocation();
  const heading = useRef<HTMLSpanElement>(null);
  const requestedFocus = !visit.invalid ? visit.focus : undefined;
  const contextMatches = !visit.hasContext || visit.context === context?.id;
  const router = useRouter({ warn: false });
  // The first personal preferences replace the conservative series panel. Wait for its durable links.
  const awaitingPanel = series && preferencesPending;
  const [missingFocus, setMissingFocus] = useState(false);
  useEffect(() => {
    if (series) {
      if (awaitingPanel) return;
      const frame = requestAnimationFrame(() => {
        const section = document.querySelector<HTMLElement>('[data-slot="literary-series-preview"]');
        // A Back step from a later volume takes precedence over an older address in this history entry.
        if (section && router && restoreHistoryReturnFocus(router, 'series-overview', section, reader)) return;
        if (!requestedFocus) return;
        const row = contextMatches ? document.getElementById(literaryFocusId(requestedFocus)) : null;
        const link = row && section?.contains(row) ? row.querySelector<HTMLAnchorElement>('a[href]') : null;
        setMissingFocus(!link);
        if (document.activeElement === document.body || document.activeElement?.id === 'main-content')
          (link ?? heading.current)?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!requestedFocus) {
      setMissingFocus(false);
      return;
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
  }, [requestedFocus, contextMatches, subject, source, restoreCredit, series, awaitingPanel, router, reader]);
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
