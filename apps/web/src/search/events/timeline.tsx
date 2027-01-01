import {
  EVENT_LIMITS,
  readCalendarDate,
  type EventCard,
  type EventRelation,
  type EventScope,
  type EventSearchPage,
  type EventSelection,
} from '@rezics/filter';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { SlidersHorizontal, ExternalLink } from 'lucide-react';
import { useId, useState, type MouseEvent, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { type ConditionMetadata } from '../contracts/condition-metadata';
import { VisitedPageNavigation } from '../visited-page-navigation';
import { useAdmittedPageTrail } from '../use-admitted-page-trail';
import { EventOrder, ProgressControl, TimelineControls } from './timeline-controls';
import { dateEvidence, dateLabel, eventLocale, unitLabel } from '../../subject/event-time';
import { EventRelationFields } from './relation-fields';

export type EventTimelineProps = {
  locale: string;
  scope: EventScope;
  page: EventSearchPage;
  selection?: EventSelection | undefined;
  cursor?: string | undefined;
  title?: string | undefined;
  primary?: boolean;
  href: (selection: EventSelection, cursor?: string) => string;
  subjectHref: (id: string, label?: string) => string;
  reader?: string | undefined;
  metadata?: ConditionMetadata | undefined;
  navigate?: (href: string) => void;
  controls?: ReactNode;
};
type Follow = (event: MouseEvent<HTMLAnchorElement>) => void;
type Visit = EventTimelineProps & { selection: EventSelection; follow: Follow };

function canFollow(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    !event.button &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    (!event.currentTarget.target || event.currentTarget.target === '_self')
  );
}

function fixed(scope: EventScope, relation: EventRelation) {
  if (scope.axis === 'story' && relation.property === 'rezics:storyWork' && relation.subjectId === scope.work)
    return true;
  return scope.relations?.some(
    (filter) =>
      filter.property === relation.property &&
      filter.in.length === 1 &&
      filter.in[0] === relation.subjectId &&
      !filter.concept?.includeChildren,
  );
}

function related(visit: Visit, relation: EventRelation) {
  const { scope, selection, href, locale, follow } = visit;
  const relations = selection.relations ?? [];
  const applied = relations.some(
    (filter) => filter.property === relation.property && filter.in.includes(relation.subjectId),
  );
  const key = [relation.property, relation.subjectId, relation.role?.subjectId].join('/');
  const label = relation.name;
  if (applied || fixed(scope, relation) || relations.length + (scope.relations?.length ?? 0) >= EVENT_LIMITS.relations)
    return (
      <span key={key} className="font-medium">
        {label}
      </span>
    );
  const next = { ...selection, relations: [...relations, { property: relation.property, in: [relation.subjectId] }] };
  return (
    <a
      key={key}
      href={href(next)}
      onClick={follow}
      className="ui-touch-target max-w-full rounded-sm text-foreground underline decoration-muted-foreground/45 decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-2"
      aria-label={m.event_filter_by({ name: label }, eventLocale(locale))}
    >
      {label}
    </a>
  );
}

function TimelineEntry({ event, visit }: { event: EventCard; visit: Visit }) {
  const { locale, scope, subjectHref, follow } = visit;
  const options = eventLocale(locale);
  const time = dateLabel(event.date, locale);
  const uncertainty = dateEvidence(event.date, locale);
  const summary = event.relations.find((r) => r.property === 'rezics:eventKind');
  const tags = event.relations.filter(
    (r) => (r.property === 'wdt:P710' || r.property === 'wdt:P921') && !fixed(scope, r),
  );
  const primary = Array.from(new Map(tags.map((r) => [r.subjectId, r])).values()).slice(0, 4);
  return (
    <li
      data-slot="list-row"
      data-search-hit={event.id}
      className="relative ms-1 grid min-w-0 gap-x-5 gap-y-1 border-s border-border pb-5 ps-5 pt-3 last:border-transparent before:absolute before:-start-[5px] before:top-[1.2rem] before:size-[9px] before:rounded-full before:bg-muted-foreground before:outline-4 before:outline-background @xl/rows:grid-cols-[8.5rem_minmax(0,1fr)]"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm tabular-nums @xl/rows:block">
        <span className="font-semibold text-foreground">{time}</span>
        {event.date?.axis === 'story' && (
          <span className="text-muted-foreground @xl/rows:mt-1 @xl/rows:block">
            {unitLabel(scope, event.date.revealAt, locale)}
          </span>
        )}
        {summary && <div className="text-muted-foreground @xl/rows:mt-1">{related(visit, summary)}</div>}
      </div>
      <article className="min-w-0 [overflow-wrap:anywhere]">
        <h3 className="text-base font-semibold leading-snug @xl/rows:text-lg">
          <a
            href={subjectHref(event.id, event.name)}
            onClick={follow}
            data-event-subject={event.id}
            data-result-subject={event.id}
            className="ui-touch-target rounded-sm underline-offset-4 hover:underline focus-visible:outline-2"
          >
            {event.name}
          </a>
        </h3>
        {event.description && (
          <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">{event.description}</p>
        )}
        {primary.length > 0 && (
          <div className="mt-1 me-4 inline-flex max-w-full flex-wrap items-center gap-x-3 text-sm">
            {primary.map((r) => related(visit, r))}
          </div>
        )}
        {(event.relations.length > 0 || event.sources.length > 0 || uncertainty.length > 0) && (
          <NativeDisclosure
            label={m.event_sources({}, options)}
            className="mt-1 inline-block max-w-full align-baseline text-muted-foreground open:block"
          >
            <div className="space-y-2 text-foreground">
              {uncertainty.map((detail, index) => (
                <p key={index}>{detail}</p>
              ))}
              {event.sources.map((source, index) => (
                <div key={index}>
                  {source.url ? (
                    <a
                      className="ui-touch-target inline-flex max-w-full items-center gap-1 text-primary underline underline-offset-4"
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {source.label}
                      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                    </a>
                  ) : source.subjectId ? (
                    <a
                      className="text-primary underline"
                      onClick={follow}
                      href={subjectHref(source.subjectId, source.label)}
                    >
                      {source.label}
                    </a>
                  ) : (
                    source.label
                  )}
                </div>
              ))}
              <dl className="space-y-1">
                {event.relations.map((relation, index) => (
                  <div key={index} className="flex flex-wrap items-baseline gap-x-3">
                    <dt className="text-muted-foreground">{relation.propertyLabel ?? relation.property}</dt>
                    <dd>
                      {related(visit, relation)}
                      {relation.role && <span className="text-muted-foreground"> · {relation.role.name}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </NativeDisclosure>
        )}
      </article>
    </li>
  );
}

/** Keep the applied date and visible target names in view when the phone editor closes. */
function selectionSummary({ page, selection, locale }: Visit) {
  const options = eventLocale(locale);
  const parts = [];
  if (selection.text) parts.push(selection.text);
  const { gte, lte } = selection.range ?? {};
  function date(input: string) {
    const start = readCalendarDate(input);
    return start ? dateLabel({ axis: 'calendar', start }, locale) : input;
  }
  if (gte || lte) {
    const label = gte && gte === lte ? date(gte) : [gte ? date(gte) : '…', lte ? date(lte) : '…'].join(' – ');
    parts.push(label);
    if (selection.includeApproximate) parts.push(m.event_approximate({}, options));
  }
  if (selection.relations && page.state === 'ready') {
    const facts = page.events.flatMap((row) => row.relations);
    const seen = new Set<string>();
    for (const relation of selection.relations) {
      const target = facts.find((item) => item.property === relation.property && relation.in.includes(item.subjectId));
      seen.add(target && relation.in.length === 1 ? target.name : m.zone_event_relation_label({}, options));
    }
    parts.push(...seen);
  }
  return parts.join(' · ');
}

/** Shared by catalogue and Zone readers. The issuer alone can apply a refinement or advance the cursor. */
export function EventTimeline(props: EventTimelineProps) {
  const { locale, scope, page, selection = {}, href, cursor, navigate } = props;
  const options = eventLocale(locale);
  const title = props.title ?? m.event_title({}, options);
  const id = useId();
  const router = useRouter({ warn: false });
  const [open, setOpen] = useState(false);
  const identity = JSON.stringify([props.reader, locale, href(selection), scope]);
  const trail = useAdmittedPageTrail(
    identity,
    cursor,
    page.next,
    page.state === 'ready' ? 'ready' : 'pending',
    'event-timeline',
  );
  function go(url: string) {
    if (navigate) navigate(url);
    else if (router) void router.navigate({ href: url });
    else window.location.assign(url);
  }
  const follow: Follow = (event) => {
    if (!canFollow(event)) return;
    event.preventDefault();
    go(event.currentTarget.getAttribute('href')!);
  };
  const visit = { ...props, selection, follow };
  const controls = {
    locale,
    scope,
    selection,
    apply(next: EventSelection) {
      setOpen(false);
      go(href(next));
    },
  };
  const count = Number(!!selection.text) + Number(!!selection.range) + (selection.relations?.length ?? 0);
  return (
    <section aria-labelledby={id} className="@container/timeline min-w-0 [overflow-wrap:anywhere]">
      <header className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2">
        {props.primary ? (
          <PageHeading id={id}>{title}</PageHeading>
        ) : (
          <h2 id={id} className="text-xl font-semibold tracking-tight @3xl/timeline:text-2xl">
            {title}
          </h2>
        )}
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <Button
            variant="outline"
            type="button"
            className="@3xl/timeline:hidden"
            aria-expanded={open}
            aria-controls={id + '-filters'}
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal aria-hidden className="size-4" />
            {m.search_filters({}, options)}
            {count ? ' (' + count + ')' : ''}
          </Button>
          <EventOrder {...controls} />
        </div>
      </header>
      {!open && count > 0 && (
        <div className="mb-2 text-sm text-muted-foreground @3xl/timeline:hidden">
          <span className="sr-only">{m.search_filters({}, options)} </span>
          {selectionSummary(visit)}
        </div>
      )}
      <div className="grid min-w-0 items-start gap-5 @3xl/timeline:grid-cols-[15rem_minmax(0,1fr)] @3xl/timeline:gap-9">
        <div id={id + '-filters'} className={cn('min-w-0 space-y-4 @3xl/timeline:block', !open && 'hidden')}>
          {props.controls}
          <TimelineControls
            {...controls}
            key={identity}
            editRelations={(editor) => (
              <EventRelationFields
                {...editor}
                locale={locale}
                contextId={scope.contextId}
                metadata={props.metadata}
                known={
                  page.state === 'ready' && scope.axis === 'calendar'
                    ? page.events.flatMap((row) => row.relations)
                    : undefined
                }
                choices={
                  props.metadata && scope.axis === 'calendar'
                    ? undefined
                    : page.state === 'ready'
                      ? page.events.flatMap((row) => row.relations).filter((fact) => !fixed(scope, fact))
                      : []
                }
              />
            )}
          />
        </div>
        <div className="@container/rows min-w-0">
          {scope.axis === 'story' && (
            <div className="mb-4 border-b pb-3">
              <ProgressControl {...controls} key={identity} />
            </div>
          )}
          {page.state === 'preparing' ? (
            <div className="space-y-2">
              <p role="status" className="text-sm text-muted-foreground">
                {m.event_preparing({}, options)}
              </p>
              <a
                className="ui-touch-target font-medium text-primary underline-offset-4 hover:underline"
                href={href(selection, page.next)}
                onClick={follow}
              >
                {m.prq_continue({}, options)}
              </a>
            </div>
          ) : (
            <>
              {page.events.length ? (
                <ol aria-label={title} key={identity + (cursor ?? '')}>
                  {page.events.map((event) => (
                    <TimelineEntry key={event.id} visit={visit} event={event} />
                  ))}
                </ol>
              ) : (
                <p role="status" className="py-6 text-sm text-muted-foreground">
                  {page.next
                    ? m.search_recovery_sparse({}, options)
                    : cursor
                      ? m.search_recovery_exhausted({}, options)
                      : m.event_empty({}, options)}
                </p>
              )}
              <div className="mt-5 flex justify-center">
                <VisitedPageNavigation
                  section={title}
                  current={cursor}
                  offered={page.next}
                  trail={trail}
                  locale={locale}
                  href={(next) => href(selection, next)}
                  onMove={(activation) => go(activation.href)}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
