import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { ScrollArea } from '@rezics/ui/shadcn/scroll-area';
import { useRouter } from '@tanstack/react-router';
import { useContext, useId, type MouseEvent } from 'react';
import { rememberHistoryReturnFocus } from '../../../shell/history-return-focus';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { qualifiedNotes } from '../../../subject/qualified-relations';
import type { Reader } from '../../../subject/reader';
import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import type { SubjectPageData } from '../../pages/page-model';
import { pageText, type PageLink } from '../../pages/shared';
import { SeriesMembershipContext } from '../../pages/series-membership';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { subjectBody } from '../../pages/subject-read';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryGrain, type LiteraryRow } from './model';
import { literaryAddress, literaryDestination } from './navigation';
import { LiteraryStatus } from './sections';

/** The series preview reuses the current inverse membership page. Contents owns chapter traversal. */
export function LiterarySeriesPreview({
  page,
  locale,
  reader,
  link: Link,
}: {
  page: SubjectPageData;
  locale: string;
  reader: Reader;
  link: PageLink;
}) {
  const headingId = useId();
  const router = useRouter({ warn: false });
  const catalogue = page.catalogue;
  const membership = useContext(SeriesMembershipContext);
  if (!membership || !catalogue?.definitions) return null;
  const root = subjectBody(page)?.subject;
  if (!root || root.type !== catalogue.type || literaryGrain(root.type, catalogue.definitions) !== 'series')
    return null;
  const { rows, state, withheld, native } = membership;
  if (state === 'empty' || state === 'withheld') return null;
  const o = { locale: locale as never };
  const realm = subjectPageRealm(page);
  const address = { id: root.id, label: pageText(root.labels, locale).text, context: page.context, realm, locale };
  const focusFor = (row: LiteraryRow) => `series:${native.node}:${row.statement.id}:${row.id}`;
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    const href = event.currentTarget.getAttribute('href');
    if (
      !router ||
      !href ||
      !rememberHistoryReturnFocus(router, 'series-overview', event, page.requestedReader ?? undefined)
    )
      return;
    event.preventDefault();
    void router.navigate({ href });
  };
  const title =
    rows.length && rows.every((row) => literaryGrain(row.type, catalogue.definitions) === 'work')
      ? m.book_contents_published_volumes({}, o)
      : m.subject_works({}, o);
  const list = (
    <ul key={membership.key} className="grid min-w-0 gap-x-6 md:grid-cols-2">
      {rows.map((row) => {
        const name = row.label.text || m.subject_value_unlabelled({}, o);
        const notes = qualifiedNotes(row.statement, row.related, locale);
        const focus = focusFor(row);
        const back = literaryAddress({ ...address, view: 'overview', focus });
        return (
          <li key={row.key} id={literaryFocusId(focus)} className="min-w-0 border-t border-border">
            <ContentItemFrame as="div" className="flex min-w-0 items-center gap-3 py-3">
              <Cover
                size="xs"
                decorative
                subject={{ id: row.id, title: name, types: [row.type] }}
                cover={row.cover ?? null}
                suitability={reader.suitability}
                src={coverSrc}
              />
              <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                <ContentItemHeading level={3} className="font-semibold leading-snug">
                  <ContentItemTitleLink
                    as={Link}
                    data-history-return-key={focus}
                    onClick={open}
                    href={literaryDestination(row.id, name, locale, back, realm, page.context)}
                    lang={row.label.lang}
                    className="scroll-my-36 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <bdi>{name}</bdi>
                  </ContentItemTitleLink>
                </ContentItemHeading>
                {notes.length > 0 && (
                  <MetaLine className="block text-sm text-muted-foreground" items={notes.map((note) => note.text)} />
                )}
              </div>
            </ContentItemFrame>
          </li>
        );
      })}
    </ul>
  );
  return (
    <OverviewSection
      data-slot="literary-series-preview"
      headingId={headingId}
      title={title}
      count={!withheld && state === 'ready' && <OverviewSectionCount count={native.count} locale={locale} />}
      link={Link}
      href={page.views?.includes('contents') ? literaryAddress({ ...address, view: 'contents' }) : undefined}
    >
      {state !== 'ready' && <LiteraryStatus state={state} locale={locale} />}
      {rows.length > 6 ? <ScrollArea className="h-96 min-w-0 pe-3">{list}</ScrollArea> : rows.length > 0 && list}
    </OverviewSection>
  );
}
