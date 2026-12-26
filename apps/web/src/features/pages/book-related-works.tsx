import { useEffect, useRef } from 'react';
import { useRouter } from '@tanstack/react-router';
import {
  PAGE_GLOBAL_CONTEXT,
  type RelatedWorkReason,
  type SubjectStreams,
  relatedWorkProperties,
} from '@rezics/composition';
import { Cover } from '@rezics/ui/cover';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import { restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { relatedBookVisit, useRelatedBookOpen } from '../catalogue/literary-reader/overview';
import { literaryAddress } from '../catalogue/literary-reader/navigation';
import { useLiteraryVisitLocation } from '../catalogue/literary-visit/location';
import { literaryFocusId } from '../catalogue/literary-visit/navigation';
import { nativePageMessage, PageReadState } from './page-read-state';
import { OverviewHeading, OverviewSection, useOverview } from './overview-section';
import { CoverList } from './cover-list';
import type { Item } from './overview';
import { usePanelAnchor } from './overview-context';
import { isRecord } from './shared';
import { subjectStreamHref } from './subject-streams';
import { nativeSummary } from './type-list-page-admission';
import { withSubjectVisitReturn } from './subject-visit-navigation';

const directoryFocus = 'related:directory';

function reason(value: unknown): value is RelatedWorkReason {
  return (
    isRecord(value) &&
    (value.direction === 'in' || value.direction === 'out') &&
    relatedWorkProperties.some((property) => property === value.property) &&
    typeof value.holder === 'string' &&
    !!value.holder.trim() &&
    typeof value.statement === 'string' &&
    !!value.statement.trim()
  );
}

function relatedItem(row: unknown) {
  if (
    !isRecord(row) ||
    typeof row.target !== 'string' ||
    !isRecord(row.summary) ||
    typeof row.summary.type !== 'string' ||
    !nativeSummary(row.summary, row.target, row.summary.type) ||
    !row.summary.label ||
    typeof row.summary.label === 'string' ||
    !row.summary.label.value.trim() ||
    !reason(row.reason)
  )
    return [];
  return [
    {
      target: row.target,
      summary: row.summary,
      label: { text: row.summary.label.value, lang: row.summary.label.language },
      reason: row.reason,
      additional: Array.isArray(row.additional) ? row.additional.filter(reason) : [],
    },
  ];
}

function address(href: string, node: string, cursor?: string) {
  const url = new URL(subjectStreamHref(href, node), 'https://rezics.invalid');
  if (cursor) url.searchParams.set('cursor', cursor);
  return url.pathname + url.search + url.hash;
}

/** One mounted read for the preview or directory. Only native stream links open the statements. */
export function BookRelatedWorks({
  node,
  href,
  directory,
}: {
  node: string;
  href?: string | undefined;
  directory?: SubjectStreams | undefined;
}) {
  const state = useOverview(node);
  const id = usePanelAnchor(node);
  const open = useRelatedBookOpen(state?.value.cacheReader, directory ? 'book-directory' : 'book-relations');
  const list = useRef<HTMLUListElement>(null);
  const location = useLiteraryVisitLocation();
  const router = useRouter({ warn: false });
  const context = state?.value.context?.id;
  const cacheReader = state?.value.cacheReader ?? undefined;
  const section = state?.section;
  useEffect(() => {
    if (!directory || !list.current || id !== node) return;
    const find = (key: string) => {
      const item = document.getElementById(key);
      return item && list.current?.contains(item)
        ? (item.querySelector<HTMLAnchorElement>('a[href]') ?? undefined)
        : undefined;
    };
    if (router && restoreHistoryReturnFocus(router, 'book-directory', list.current, cacheReader, find)) return;
    if (
      !location.invalid &&
      location.focus?.startsWith('related:') &&
      (!location.hasContext || location.context === context)
    )
      find(literaryFocusId(location.focus))?.focus();
  }, [
    directory,
    id,
    node,
    cacheReader,
    context,
    location.focus,
    location.hasContext,
    location.context,
    location.invalid,
    router,
    section?.ok,
  ]);
  if (!state?.value.subject) return null;
  const { value } = state;
  const options = { locale: value.locale as never };
  const title = m.work_franchise_title({}, options);
  const headingId = directory ? id + '-title' : literaryFocusId(directoryFocus);
  const Link = value.link;
  const directoryHref =
    !directory && href
      ? withSubjectVisitReturn(
          href,
          literaryAddress({
            id: state.value.subject,
            label: value.subjectLabel ?? '',
            view: 'overview',
            locale: value.locale,
            realm:
              value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined),
            context: value.context,
            focus: directoryFocus,
          }),
          value.locale,
        )
      : undefined;
  const body =
    section?.ok &&
    section.read.kind === 'relatedWorks' &&
    section.read.id === value.subject &&
    (section.read.context ?? PAGE_GLOBAL_CONTEXT) === (context ?? PAGE_GLOBAL_CONTEXT)
      ? section.body
      : undefined;
  const cursor =
    section?.ok && section.read.kind === 'relatedWorks'
      ? section.read.cursor
      : directory && href
        ? (new URL(href, 'https://rezics.invalid').searchParams.get('cursor') ?? undefined)
        : undefined;
  const restart = cursor && section && !section.ok && (section.status === 409 || section.status === 400);
  const items = body && Array.isArray(body.items) ? body.items.flatMap(relatedItem) : undefined;
  if (items?.length === 0 && !directory) return null;
  const next = typeof body?.next === 'string' ? body.next : undefined;
  const previous = typeof body?.previous === 'string' ? body.previous : undefined;
  function reasonLabel(entry: RelatedWorkReason) {
    const property = value.relations[entry.property];
    return (
      (entry.direction === 'in' ? property?.label : property?.forwardLabel) ||
      m.subject_relation_group_association({}, options)
    );
  }
  if (!directory && items) {
    return (
      <section
        id={id}
        aria-labelledby={headingId}
        data-slot="book-related-works"
        className="min-w-0 scroll-mt-32"
        onClickCapture={open}
      >
        <CoverList
          items={items.map(({ target, label, summary, reason }): Item => ({
            id: target,
            label,
            summary,
            statement: reason.statement,
            notes: [reasonLabel(reason)],
            gated: false,
          }))}
          label={title}
          value={value}
          discovery={{
            heading: <OverviewHeading headingId={headingId} title={title} link={Link} href={directoryHref} />,
          }}
          itemVisit={(item) => relatedBookVisit(value, item)}
        />
      </section>
    );
  }
  return (
    <OverviewSection
      id={id}
      headingId={headingId}
      title={title}
      data-slot="book-related-works"
      className="scroll-mt-32"
      link={Link}
      href={directoryHref}
    >
      {restart && section && !section.ok ? (
        <p role="alert" className="text-sm text-muted-foreground">
          {nativePageMessage(section, value.locale)}
        </p>
      ) : !items ? (
        <PageReadState
          failure={section && !section.ok ? section : {}}
          locale={value.locale}
          describedBy={headingId}
          href={value.currentHref ?? ''}
        />
      ) : !items.length ? (
        <p role="status">{m.subject_relation_empty_page({}, options)}</p>
      ) : (
        <ul ref={list} onClickCapture={open} className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((row) => {
            const { summary, label } = row;
            const visit = relatedBookVisit(
              value,
              { id: row.target, label, statement: row.reason.statement, gated: false },
              directory ? { node, cursor } : undefined,
            );
            if (!visit) return null;
            const reasons = [row.reason, ...row.additional];
            return (
              <li
                key={row.target}
                id={(id === node ? '' : id + '-') + visit.rowId}
                data-work={row.target}
                className="relative flex min-w-0 scroll-mt-32 items-center gap-3"
              >
                <Cover
                  decorative
                  subject={coverSubject(row.target, label.text, summary)}
                  cover={coverOf(summary)}
                  size="xs"
                  src={coverSrc}
                  suitability={value.reader.suitability}
                  labels={value.labels.cover}
                  maxBlockSize={76}
                />
                <div className="min-w-0 space-y-1">
                  <Link
                    href={visit.href}
                    lang={label.lang}
                    className="block font-semibold leading-snug wrap-anywhere underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:after:rounded-sm focus-visible:after:outline-2 focus-visible:after:outline-ring"
                  >
                    {label.text}
                  </Link>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm leading-snug wrap-anywhere text-muted-foreground">
                    {reasons.map((entry) => {
                      const text = reasonLabel(entry);
                      const stream = directory?.entries.find(
                        (item) =>
                          item.property === entry.property &&
                          item.direction === (entry.direction === 'in' ? 'inverse' : 'forward'),
                      );
                      return stream && href ? (
                        <a
                          key={entry.statement}
                          data-holder={entry.holder}
                          data-statement={entry.statement}
                          className="relative underline decoration-border underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                          href={subjectStreamHref(href, stream.node)}
                        >
                          {text}
                        </a>
                      ) : (
                        <span key={entry.statement}>{text}</span>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {directory && href && (next || cursor) && (
        <div className="flex flex-wrap items-center gap-3">
          {cursor && (
            <a
              href={address(href, node, items ? previous : undefined)}
              rel={items ? 'prev' : undefined}
              className={buttonVariants({ variant: 'outline' })}
            >
              {items ? m.subject_connections_previous({}, options) : m.subject_relation_restart({}, options)}
            </a>
          )}
          {next && (
            <a href={address(href, node, next)} rel="next" className={buttonVariants({ variant: 'outline' })}>
              {m.subject_connections_next({}, options)}
            </a>
          )}
        </div>
      )}
    </OverviewSection>
  );
}
