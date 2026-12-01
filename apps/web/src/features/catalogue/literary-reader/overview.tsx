import { useEffect, useRef, useState } from 'react';
import { cn } from '@rezics/ui/utils';
import { useLiteraryVisitLocation } from '../literary-visit/location';
import { literaryFocusId } from '../literary-visit/navigation';
import type { SelectedContext } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { literaryAddress } from './navigation';
import { literaryStyle } from './style';
import { HostedBookSubjectReaderLink } from '../../../books/reader/route';
import { BookShelfLink } from '../../../books/catalogue/shelf-link';
import { formatCount } from '../../count';
import type { ViewTab } from '../../pages/views';

/** Fresh destinations deliberately omit preview node/cursor: the full view owns its native plan. */
export function LiteraryOverviewDestinations({
  subject,
  label,
  locale,
  views,
  series = false,
  context,
  realm,
  anchor = false,
  hostedReader = false,
  shelfType,
  source,
}: {
  subject: string;
  label: string;
  locale: string;
  views: readonly ViewTab[];
  series?: boolean;
  context?: SelectedContext | null | undefined;
  realm?: string | undefined;
  anchor?: boolean;
  hostedReader?: boolean;
  shelfType?: string | undefined;
  source?: object;
}) {
  const visit = useLiteraryVisitLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const requestedFocus = anchor && !visit.invalid ? visit.focus : undefined;
  const contextMatches = !visit.hasContext || visit.context === context?.id;
  const [missingFocus, setMissingFocus] = useState(false);
  useEffect(() => {
    if (!requestedFocus) {
      setMissingFocus(false);
      return;
    }
    const row = contextMatches ? document.getElementById(literaryFocusId(requestedFocus)) : null;
    const target = row?.closest('[data-slot="edition-translator-credit"]') ? row : null;
    setMissingFocus(!target);
    if (document.activeElement === document.body) (target ?? heading.current)?.focus();
  }, [requestedFocus, contextMatches, subject, source]);
  const o = { locale: locale as never };
  const destinations = [
    { view: 'contents', title: series ? m.book_contents_published_volumes({}, o) : m.subject_contents({}, o) },
    { view: 'editions', title: m.subject_editions({}, o) },
    { view: 'relations', title: m.subject_relations({}, o) },
  ].flatMap((destination) => {
    const tab = views.find(({ view }) => view === destination.view);
    return tab ? [{ ...destination, count: formatCount(tab.count, locale) }] : [];
  });
  if (!destinations.length && !requestedFocus && !hostedReader && !shelfType) return null;
  return (
    <nav
      id={anchor ? 'literary-reader' : undefined}
      data-slot="literary-overview-destinations"
      aria-label={m.literary_reader_explore({}, o)}
      className={literaryStyle.separator}
    >
      <h2
        ref={heading}
        id={anchor ? 'literary-reader-title' : undefined}
        tabIndex={-1}
        className={literaryStyle.heading}
      >
        {m.literary_reader_explore({}, o)}
      </h2>
      {requestedFocus && missingFocus && (
        <p role="status" className={literaryStyle.muted}>
          {m.literary_visit_currentness({}, o)}
        </p>
      )}
      <ul className="divide-y divide-border">
        {(hostedReader || shelfType) && (
          <li className="flex flex-wrap gap-x-6">
            {hostedReader && (
              <HostedBookSubjectReaderLink
                subjectId={subject}
                locale={locale}
                workReturn={literaryAddress({ id: subject, label, locale, view: 'overview', realm, context })}
              />
            )}
            {shelfType && <BookShelfLink locale={locale} type={shelfType} />}
          </li>
        )}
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
