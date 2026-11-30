import { useEffect, useRef } from 'react';
import { ArrowRight, BookCopy, BookOpen, GitFork } from 'lucide-react';
import { useLiteraryVisitLocation } from '../literary-visit/location';
import type { SelectedContext } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { literaryAddress } from './navigation';
import { literaryStyle } from './style';
import { HostedBookSubjectReaderLink } from '../../../books/reader/route';
import { BookShelfLink } from '../../../books/catalogue/shelf-link';
import type { ViewTab } from '../../pages/views';
import { formatCount } from '../../count';

/** Fresh destinations deliberately omit preview node/cursor: the full view owns its native plan. */
export function LiteraryOverviewDestinations({
  subject,
  label = '',
  locale,
  views,
  tabs,
  context,
  realm,
  anchor = false,
  readingType,
}: {
  subject: string;
  label?: string;
  locale: string;
  views: readonly string[];
  tabs?: readonly ViewTab[] | undefined;
  context?: SelectedContext | null | undefined;
  realm?: string | undefined;
  anchor?: boolean;
  readingType?: string | undefined;
}) {
  const visit = useLiteraryVisitLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  const missingFocus = anchor && !visit.invalid && !!visit.focus;
  useEffect(() => {
    if (missingFocus && document.activeElement === document.body) heading.current?.focus();
  }, [missingFocus, subject]);
  const o = { locale: locale as never };
  const destinations = [
    {
      view: 'contents',
      title: readingType === 'schema:BookSeries' ? m.literary_reader_volumes({}, o) : m.subject_contents({}, o),
      Icon: BookOpen,
    },
    { view: 'editions', title: m.literary_reader_editions({}, o), Icon: BookCopy },
    { view: 'relations', title: m.subject_relations({}, o), Icon: GitFork },
  ].filter(({ view }) => views.includes(view));
  if (!destinations.length && !missingFocus && !readingType) return null;
  return (
    <nav
      id={anchor ? 'literary-reader' : undefined}
      data-slot="literary-overview-destinations"
      aria-label={m.literary_reader_explore_book({}, o)}
      className="min-w-0 border-t border-border pt-6 sm:pt-8"
    >
      <h2
        ref={heading}
        id={anchor ? 'literary-reader-title' : undefined}
        tabIndex={-1}
        className="text-2xl font-semibold leading-tight tracking-tight focus-visible:outline-2 focus-visible:outline-ring sm:text-3xl"
      >
        {m.literary_reader_explore_book({}, o)}
      </h2>
      {missingFocus && (
        <p role="status" className={literaryStyle.muted}>
          {m.literary_visit_currentness({}, o)}
        </p>
      )}
      <ul className="mt-4 divide-y divide-border/70">
        {destinations.map(({ view, title, Icon }) => (
          <li key={view} className="min-w-0">
            <a
              className="group flex min-h-14 min-w-0 items-center gap-3 py-3 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:gap-4"
              href={literaryAddress({ id: subject, label, locale, view, realm, context }).replace(
                /#literary-reader$/,
                view === 'relations' ? '' : '#literary-reader',
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{title}</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {formatCount(tabs?.find((tab) => tab.view === view)?.count, locale)}
              </span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
            </a>
          </li>
        ))}
      </ul>
      {readingType && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 [&_a]:min-h-10">
          <HostedBookSubjectReaderLink subjectId={subject} locale={locale} />
          <BookShelfLink locale={locale} type={readingType} />
        </div>
      )}
    </nav>
  );
}

import type { Subject, Related } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import { literarySelected, type LiteraryDefinitions } from './model';
import { LiteraryFacts } from './facts';

/** The generic About renders supplied facts; these two absent values still have literary meaning. */
export function LiteraryOverviewGaps({
  work,
  related,
  definitions,
  directions,
  digest,
  reader,
  locale,
}: {
  work: Subject;
  related: Related;
  definitions: LiteraryDefinitions;
  directions: ReleasedRelationDirectionResult[] | undefined;
  digest: string | undefined;
  reader: Reader;
  locale: string;
}) {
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
