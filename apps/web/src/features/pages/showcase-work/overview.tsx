import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useId, useMemo } from 'react';
import type { PageContinuation } from '@rezics/composition';
import type { SubjectPageData, subjectBody } from '../subject';
import { selectWorkFranchiseRegion, type WorkFranchiseSelection } from './selection';
import { pickText } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import type { Related, Subject } from '../../../subject/types';
import type { RelationDefinition } from '../../../subject/relations';
import { PlainLink, spoilerLevel, type PageLink } from '../shared';
import { SpoilerBlur } from '../values';
import { connectionReturnHref, withSubjectVisitReturn } from '../subject-visit-navigation';
import { OverviewSectionCount, OverviewTitle } from '../overview-section';
import { OverviewContext, holderItems, statementItems, type Section } from '../overview';
import type { ProfileRelationWindow } from '../views';
import { kindLabel, WorkRelation } from './relation';
import { uncoveredWorkDestinations, workDestinations, workFranchiseGroups, WORK_FRANCHISE_PREVIEW } from './model';
import { useWorkRegionReturn } from './return';

const workLink =
  'inline-flex w-full flex-col items-start justify-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

type PresentationProps = {
  definitions: Record<string, RelationDefinition>;
  locale: string;
  /** A validated same-locale Subject visit return. Web owns destination/return composition. */
  returnTo: string;
  currentHref?: string | undefined;
  relationsHref?: string;
  readerSpoiler?: number;
  link?: PageLink;
};

export type WorkFranchiseReadingProps = PresentationProps &
  (
    | { subject: Subject; related: Related; windows?: ProfileRelationWindow[] }
    | {
        /** The unchanged acknowledged loadSubjectPage result, including Context and reader binding. */
        page: SubjectPageData;
        selection: WorkFranchiseSelection;
        /** subjectBody(page), retaining the installed Subject/value projection from this same page. */
        reading: ReturnType<typeof subjectBody>;
        /** Web acquires and mounts the successor through loadSubjectPage; this component never refills. */
        onContinue?: (continuation: PageContinuation) => void;
      }
  );

/** The overview and selected native region share this renderer and the installed OverviewContext. */
export function WorkFranchiseReading(props: WorkFranchiseReadingProps) {
  const { definitions, locale, returnTo, currentHref, relationsHref, link = PlainLink } = props;
  // Render conservatively while preparation remains distinct from an actual preference.
  const readerSpoiler = props.readerSpoiler ?? 0;
  const page = 'page' in props ? props.page : undefined;
  const selection = 'selection' in props ? props.selection : undefined;
  const region = useMemo(
    () => (page && selection ? selectWorkFranchiseRegion(page, selection) : undefined),
    [page, selection?.node, selection?.property, selection?.direction, selection?.cursor],
  );
  const subject = 'subject' in props ? props.subject : props.reading?.subject;
  const related = 'related' in props ? props.related : props.reading?.related;
  const regionWindows = useMemo(() => (region ? [region.window] : []), [region]);
  const windows = 'windows' in props ? props.windows : page ? regionWindows : undefined;
  const heading = useId();
  const options = { locale: locale as never };
  const value = useContext(OverviewContext);
  const journey = useWorkRegionReturn({
    sources: page ? [definitions, page] : [subject, related, definitions, windows],
    reader: page?.requestedReader ?? value?.cacheReader ?? null,
    descriptor: JSON.stringify([
      value?.context,
      value?.cacheReader,
      value?.releaseDigest,
      value?.viewer,
      page?.context,
      page?.requestedRealm,
      page?.requestedBoard,
      page?.requestedReader,
      page?.catalogue?.digest,
      selection,
    ]),
    currentHref,
    fallbackHref: returnTo,
    locale,
    spoiler: props.readerSpoiler,
    preferences: props.readerSpoiler === undefined ? undefined : JSON.stringify([props.readerSpoiler, value?.reader]),
    release: subject?.release ?? '',
    revision: subject?.revision ?? 0,
  });
  if (!journey.available || !subject || !related || (page && !region))
    return (
      <section id="work-franchise" data-slot="work-franchise" aria-labelledby={heading} className="space-y-3">
        <h2 id={heading} ref={journey.heading} tabIndex={-1}>
          {m.work_franchise_title({}, options)}
        </h2>
        <p role="status">{m.subject_relation_changed({}, options)}</p>
        <a href={journey.restartHref} className={workLink}>
          {m.subject_relation_restart({}, options)}
        </a>
      </section>
    );
  if (windows !== undefined) {
    const groups = workFranchiseGroups(subject.id, windows, definitions, page !== undefined);
    const extras = uncoveredWorkDestinations(
      subject,
      related,
      definitions,
      groups.flatMap((group) => group.relations),
    );
    const Link = link;
    return (
      <section
        id="work-franchise"
        data-slot="work-franchise"
        aria-labelledby={heading}
        className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
      >
        <h2 id={heading} ref={journey.heading} tabIndex={-1} className="text-xl font-semibold">
          {m.work_franchise_title({}, options)}
        </h2>
        {journey.missing && (
          <div role="status" className="space-y-2">
            <p>{m.character_work_return_missing({}, options)}</p>
            <a href={journey.restartHref} className={workLink}>
              {m.subject_relation_restart({}, options)}
            </a>
          </div>
        )}
        {!groups.length && !extras.length && <p role="status">{m.work_relations_unsupported({}, options)}</p>}
        {groups.map((group) => {
          const { window, stream } = group;
          const direction = window.direction === 'inverse' ? 'in' : 'out';
          const connections = connectionReturnHref(
            subject.id,
            value?.subjectLabel ?? value?.unlabelled ?? '',
            locale,
            value?.realm,
            { stream },
          );
          const gated = group.relations.some((relation) => spoilerLevel(relation.statement) > readerSpoiler);
          const streamReturn = journey.returnToFor({ stream, node: window.node });
          const href = withSubjectVisitReturn(connections, streamReturn, locale);
          const linkedHeading = group.state === 'ready' && !page && group.label;
          const title =
            linkedHeading &&
            direction === 'in' &&
            window.property === 'wdt:P179' &&
            subject.type === 'schema:BookSeries' &&
            !gated &&
            group.relations.length &&
            group.relations.every((relation) => relation.kind === 'book')
              ? m.book_contents_published_volumes({}, options)
              : group.label || m.work_franchise_relation_label_unavailable({}, options);
          const section: Section = {
            ok: true,
            read: {
              kind: direction === 'in' ? 'links' : 'relations',
              id: subject.id,
              property: window.property,
              limit: window.limit ?? 20,
            },
            body: { [direction === 'in' ? 'links' : 'relations']: window.rows },
          };
          const items =
            value && group.state === 'ready'
              ? direction === 'in'
                ? holderItems(section.body, window.rows.length, locale, readerSpoiler)
                : statementItems(section, window.property, window.rows.length, value)
              : undefined;
          return (
            <section
              key={`${journey.key}:${window.node}:${stream}`}
              data-work-stream={stream}
              data-work-node={window.node}
              className="min-w-0 space-y-2 pt-2"
            >
              <header className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 ref={journey.streamFocusFor(stream, window.node)} tabIndex={-1} className="text-lg font-semibold">
                  <OverviewTitle title={title} href={linkedHeading ? href : undefined} link={Link} />
                </h3>
                {items && !group.unavailable && !gated && <OverviewSectionCount count={window.count} locale={locale} />}
                {!linkedHeading && (
                  <span className="text-sm text-muted-foreground">
                    {direction === 'in'
                      ? m.subject_connections_in({}, options)
                      : m.subject_connections_out({}, options)}
                  </span>
                )}
              </header>
              {group.state === 'absent' ? (
                <p role="status">{m.work_franchise_stream_absent({}, options)}</p>
              ) : group.state === 'unsupported' ? (
                <p role="status">{m.work_franchise_stream_unsupported({}, options)}</p>
              ) : group.state === 'unavailable' || !value ? (
                <p role="status">
                  {window.status === 401 || window.status === 403
                    ? m.work_franchise_stream_refused({}, options)
                    : window.status === 404
                      ? m.work_franchise_stream_concealed({}, options)
                      : m.subject_relation_unavailable({}, options)}
                </p>
              ) : group.state === 'concealed' ? (
                <p role="status">{m.work_franchise_stream_concealed({}, options)}</p>
              ) : group.state === 'empty' ? (
                <p role="status">{m.subject_relation_empty_page({}, options)}</p>
              ) : null}
              {page && (group.state === 'unavailable' || group.state === 'absent') && (
                <a href={streamReturn} className={workLink}>
                  {m.subject_section_retry({}, options)}
                </a>
              )}
              {value &&
                group.preview.map((relation) => {
                  const item = items?.items.find(
                    (item) => item.statement === relation.statement.id && item.id === relation.id,
                  );
                  if (!item) return null;
                  const returnToFor = (focus: 'browse' | 'evidence') =>
                    journey.returnToFor({
                      stream,
                      node: window.node,
                      statement: relation.statement.id,
                      holder: relation.holder,
                      focus,
                    });
                  const rowReturn = returnToFor('browse');
                  // The opener belongs to this original stream, even when its assertion is incoming.
                  const WorkLink: PageLink = (props) => (
                    <Link {...props} href={withSubjectVisitReturn(props.href, rowReturn, locale)} />
                  );
                  return (
                    <WorkRelation
                      key={JSON.stringify([relation.holder, relation.statement.id, relation])}
                      grouped
                      relation={relation}
                      item={item}
                      value={{ ...value, link: WorkLink }}
                      label={group.label!}
                      returnHref={rowReturn}
                      returnToFor={returnToFor}
                      restoreFocus={journey.focusFor(stream, window.node, relation.statement.id, relation.holder)}
                      connectionsHref={connections}
                    />
                  );
                })}
              {group.unavailable && <p role="status">{m.subject_relation_unavailable({}, options)}</p>}
              {window.caughtUp === false && <p role="status">{m.work_franchise_stream_historical({}, options)}</p>}
              {page &&
                region?.continuation &&
                'onContinue' in props &&
                props.onContinue &&
                (() => {
                  const continuation = region.continuation;
                  const next = (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="ui-control-sm w-full justify-start"
                      onClick={() => {
                        if (journey.current()) props.onContinue?.(continuation);
                      }}
                    >
                      {m.subject_connections_next({}, options)}
                    </Button>
                  );
                  return gated ? (
                    <SpoilerBlur
                      defer
                      key={journey.key}
                      resetKey={readerSpoiler}
                      canReveal={journey.current}
                      label={value?.spoilerShow ?? m.thread_reveal_spoiler({}, options)}
                      hideLabel={value?.labels.spoilerHide ?? m.subject_spoiler_hide({}, options)}
                    >
                      {next}
                    </SpoilerBlur>
                  ) : (
                    next
                  );
                })()}
              {!linkedHeading && (
                <Link href={href} className={`${workLink} ui-touch-target text-sm font-medium`}>
                  {m.subject_connections_title({}, options)}
                </Link>
              )}
            </section>
          );
        })}
        {value &&
          extras.map((destination) => {
            const href = connectionReturnHref(subject.id, value.subjectLabel ?? value.unlabelled, locale, value.realm, {
              stream: `out:${destination.property}`,
            });
            const WorkLink: PageLink = (props) => (
              <Link {...props} href={withSubjectVisitReturn(props.href, href, locale)} />
            );
            const title = pickText(destination.target.labels, locale);
            return (
              <WorkRelation
                key={JSON.stringify([
                  subject.id,
                  subject.context,
                  subject.release,
                  subject.revision,
                  destination,
                  journey.key,
                ])}
                relation={{
                  holder: subject.id,
                  direction: 'out',
                  property: destination.property,
                  statement: destination.statement,
                  id: destination.id,
                  label: title.text,
                  kind: destination.kind,
                  related,
                }}
                item={{
                  id: destination.id,
                  label: { text: title.text, lang: title.lang ?? undefined },
                  notes: [],
                  gated: false,
                }}
                value={{ ...value, link: WorkLink }}
                label={destination.relation.forwardLabel ?? ''}
                returnHref={href}
              />
            );
          })}
      </section>
    );
  }
  const destinations = workDestinations(subject, related, definitions).slice(0, WORK_FRANCHISE_PREVIEW.total);
  if (!destinations.length) return null;
  const Link = link;
  if (value) {
    return (
      <section
        data-slot="work-franchise"
        aria-labelledby={heading}
        className="min-w-0 space-y-3 [overflow-wrap:anywhere]"
      >
        <h2 id={heading} ref={journey.heading} tabIndex={-1} className="text-xl font-semibold">
          {m.work_franchise_title({}, options)}
        </h2>
        {destinations.map((destination) => {
          const href = connectionReturnHref(subject.id, value.subjectLabel ?? value.unlabelled, locale, value.realm, {
            stream: `out:${destination.property}`,
          });
          const WorkLink: PageLink = (props) => (
            <Link {...props} href={withSubjectVisitReturn(props.href, href, locale)} />
          );
          const title = pickText(destination.target.labels, locale);
          return (
            <WorkRelation
              key={JSON.stringify([
                subject.id,
                subject.context,
                subject.release,
                subject.revision,
                destination,
                journey.key,
              ])}
              relation={{
                holder: subject.id,
                direction: 'out',
                property: destination.property,
                statement: destination.statement,
                id: destination.id,
                label: title.text,
                kind: destination.kind,
                related,
              }}
              item={{
                id: destination.id,
                label: { text: title.text, lang: title.lang ?? undefined },
                notes: [],
                gated: false,
              }}
              value={{ ...value, link: WorkLink }}
              label={destination.relation.forwardLabel ?? ''}
              returnHref={href}
            />
          );
        })}
        <Link
          href={connectionReturnHref(subject.id, value.subjectLabel ?? value.unlabelled, locale, value.realm)}
          className={workLink}
        >
          {m.subject_connections_title({}, options)}
        </Link>
      </section>
    );
  }

  return (
    <section
      data-slot="work-franchise"
      aria-labelledby={heading}
      className="min-w-0 space-y-3 [overflow-wrap:anywhere]"
    >
      <h2 id={heading} ref={journey.heading} tabIndex={-1} className="text-xl font-semibold">
        <OverviewTitle title={m.work_franchise_title({}, options)} href={relationsHref} link={Link} />
      </h2>
      <ul className="min-w-0 divide-y divide-border">
        {destinations.map(({ id, property, statement, relation, target, kind }) => {
          const title = pickText(target.labels, locale);
          const label = title.text || m.subject_value_unlabelled({}, options);
          const address = subjectHref({ id, label }, locale);
          const href = withSubjectVisitReturn(address.href, returnTo, locale);
          const kindName = kindLabel(kind, locale);
          const content = (
            <div className="min-w-0 space-y-1">
              {relation.forwardLabel ? (
                <p className="text-sm text-muted-foreground">{relation.forwardLabel}</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {m.work_franchise_relation_label_unavailable({}, options)}
                </p>
              )}
              <Link href={href} className={workLink}>
                <span className="text-sm font-medium text-muted-foreground">{kindName}</span>
                <span lang={title.lang ?? undefined} className="text-base font-semibold leading-snug">
                  {label}
                </span>
              </Link>
            </div>
          );
          const key = `${subject.id}:${subject.revision}:${subject.release}:${property}:${statement.id}`;
          return (
            <li key={key} className="min-w-0 py-3 first:pt-0 last:pb-0">
              {spoilerLevel(statement) > readerSpoiler ? (
                <SpoilerBlur
                  resetKey={readerSpoiler}
                  canReveal={journey.current}
                  label={m.thread_reveal_spoiler({}, options)}
                  hideLabel={m.subject_spoiler_hide({}, options)}
                >
                  {content}
                </SpoilerBlur>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Retained production overview placement uses the same supported producer. */
export const WorkFranchiseOverview = WorkFranchiseReading;
