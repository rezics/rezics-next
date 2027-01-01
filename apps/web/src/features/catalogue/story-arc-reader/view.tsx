import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import { Cover } from '@rezics/ui/cover';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { arcReturn, arcReturnFragment, type ArcReturn } from './navigation';
import { characterChaptersHref } from '../character-work-visit/chapter-link';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { ChevronDown, X } from 'lucide-react';
import { coverSrc } from '../../../media/cover-src';
import { OverviewHeading, OverviewSectionCount, sectionClass } from '../../pages/overview-section';
import { RelationDiscovery } from '../../pages/relation-discovery';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { countFromLinks } from '../../count';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { defaultReader, type Reader } from '../../../subject/reader';
import { SpoilerBlur } from '../../pages/values';
import { CandidateValue } from '../../pages/scalar-value';
import { contextHref } from '../../pages/context-navigation';
import { addressLease, type AddressLease } from '../../../session';
import { useArcLifetime } from './reading/use-lifetime';
import { useArcWindow } from './reading/use-window';
import { fieldLabel, spoilerLevel, type PageLink } from '../../pages/shared';
import type { PartRow } from '../work-parts';
import { storyArcType } from '../contract/media-types';
import type { ArcAddress, ArcRead, ArcStream, ArcTransport } from './model';

const action = 'ui-control justify-start text-start';
const detailAction = cn(
  buttonVariants({ variant: 'ghost', size: 'sm' }),
  'ui-control-sm min-h-11 scroll-mt-32 scroll-mb-20 text-start text-muted-foreground aria-expanded:bg-accent',
);
const button = cn(buttonVariants({ variant: 'outline' }), action);
const linkClassName = cn(buttonVariants({ variant: 'link' }), action, 'underline');
type Ready = Extract<ArcRead, { ok: true }>;
type Props = {
  id: string;
  context: string;
  locale: string;
  realm?: string | undefined;
  transport: ArcTransport;
  source: object | string;
  reader: string | null;
  settings?: Reader | undefined;
  initial?: ArcRead;
  arcSubject?: boolean;
  discover?: boolean;
  address?: string;
};

export function StoryArcReader(props: Props) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const moved = (event: Event) => {
      if (event.target instanceof Node && !section.current?.contains(event.target)) focused.current = null;
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', moved);
    return () => {
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', moved);
    };
  }, []);
  const settings = props.settings ?? defaultReader;
  const reading = useArcLifetime({
    source: props.source,
    reader: props.reader,
    descriptor: JSON.stringify([props.id, props.context, props.locale, props.realm]),
    settings: props.settings ? JSON.stringify([settings.spoilerLevel, settings.suitability]) : null,
  });
  useLayoutEffect(() => {
    if (focused.current instanceof Element && !focused.current.isConnected && document.activeElement === document.body)
      heading.current?.focus();
  }, [reading.key, reading.available]);
  const o = { locale: props.locale as never };
  const renderHeading = (page?: Ready) => {
    const stream = page?.stream;
    const membership = stream?.property === 'rezics:storyArc';
    const works = stream ? membership && stream.direction === 'inverse' : props.arcSubject;
    const other = stream && !membership ? stream.label : undefined;
    return (
      <OverviewHeading
        headingId={headingId}
        title={other?.text || (works ? m.arc_reader_works({}, o) : m.arc_reader_title({}, o))}
        titleLang={other?.lang ?? undefined}
        headingProps={{ ref: heading, tabIndex: -1 }}
        headingClassName="scroll-mt-32"
        count={
          page &&
          stream && <OverviewSectionCount count={countFromLinks(page.count, page.rows.length)} locale={props.locale} />
        }
      />
    );
  };
  const resume = props.address ? arcReturn(new URL(props.address, 'https://rezics.invalid').hash) : undefined;
  const sectionContent = (
    <section
      ref={section}
      data-slot="story-arc-reader"
      aria-labelledby={headingId}
      className={sectionClass}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {reading.available ? (
        <ArcWindow
          key={JSON.stringify([reading.key, props.address?.split('#')[1]])}
          resume={resume}
          {...props}
          settings={settings}
          renderHeading={renderHeading}
          current={reading.current}
          focusHeading={() => heading.current?.focus()}
        />
      ) : (
        <>
          {renderHeading()}
          <div className="space-y-3" role="status">
            <p>{m.arc_reader_unavailable({}, o)}</p>
            <SubjectRecovery {...props} />
          </div>
        </>
      )}
    </section>
  );
  if (props.discover && !resume) {
    return (
      <RelationDiscovery key={reading.key} label={m.arc_reader_title({}, o)}>
        {sectionContent}
      </RelationDiscovery>
    );
  }
  return sectionContent;
}

function SubjectRecovery({ id, locale, realm }: Pick<Props, 'id' | 'locale' | 'realm'>) {
  return (
    <a className={linkClassName} href={contextHref(subjectHref({ id, label: '' }, locale).href, realm)}>
      {m.arc_reader_fresh_subject({}, { locale: locale as never })}
    </a>
  );
}

type WindowProps = Omit<Props, 'source' | 'reader'> & {
  arc?: string;
  parent?: { href: string; selection: ArcReturn } | undefined;
  resume?: ArcReturn | undefined;
  renderHeading?: (page?: Ready) => ReactNode;
  current: () => boolean;
  focusHeading: () => void;
};
type Member = {
  key: string;
  id: string;
  label: string;
  trigger: HTMLButtonElement;
  keyboard: boolean;
  resume?: ArcReturn | undefined;
  lease: AddressLease;
};

/** Local selection belongs to one accepted page episode, including equal-success replacement. */
function ArcWindow({
  id,
  context,
  locale,
  realm,
  transport,
  settings = defaultReader,
  initial,
  arc,
  resume,
  parent,
  renderHeading,
  current,
  focusHeading,
}: WindowProps) {
  const o = { locale: locale as never };
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [member, setMember] = useState<Member | null>(null);
  const memberRef = useRef<Member | null>(null);
  const restore = useRef(resume);
  const focusAfter = useRef<Element | null>(null);
  const pageOpener = useRef<HTMLButtonElement | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const beforeReplace = () => {
    // Restore only focus which actually belonged to removed content; later interaction cancels it.
    const active = document.activeElement;
    focusAfter.current = active && container.current?.contains(active) ? active : null;
    memberRef.current?.lease.retire();
    memberRef.current = null;
    setMember(null);
    setExpanded(new Set());
  };
  const base: ArcAddress = { id, context, ...(arc ? { arc } : {}) };
  const rowId = useId();
  const cursor = arc ? resume?.appearanceCursor : resume?.cursor;
  const opening = resume
    ? { ...base, stream: arc ? 'forward:schema:character' : resume.stream, ...(cursor ? { cursor } : {}) }
    : undefined;
  const windowRead = useArcWindow({
    base,
    opening,
    initial: opening ? undefined : initial,
    transport,
    current,
    beforeReplace,
  });
  const { page, failure, busy, version, episode } = windowRead;
  const kindLabel = (kind: ArcStream['kind']) =>
    kind === 'sequence'
      ? m.arc_reader_sequence_label({}, o)
      : kind === 'appearance'
        ? m.arc_reader_appearances({}, o)
        : m.arc_reader_membership_label({}, o);
  const streamLabel = (stream: ArcStream) => (
    <>
      <span lang={stream.label.lang ?? undefined}>{stream.label.text || kindLabel(stream.kind)}</span>
      {' · '}
      {stream.direction === 'forward'
        ? m.character_relationships_direction_forward({}, o)
        : m.character_relationships_direction_inverse({}, o)}
    </>
  );
  const failedStream = page?.streams.find((stream) => stream.key === windowRead.pending?.address.stream);
  const failedAction = () => {
    switch (windowRead.pending?.intent) {
      case 'stream':
        return failedStream && streamLabel(failedStream);
      case 'previous':
        return m.arc_reader_previous({}, o);
      case 'more':
        return m.work_parts_more({}, o);
      case 'start':
        return m.work_parts_restart({}, o);
      case 'discover':
        return m.arc_reader_discover({}, o);
    }
  };
  // At the second page Previous already leads to the start of this stream.
  const restart =
    windowRead.previous?.cursor ||
    (!windowRead.previous && ((windowRead.rank !== 1 && windowRead.accepted?.address.cursor) || !page?.caughtUp));
  const isCurrent = () => current() && episode.current();

  useLayoutEffect(() => {
    // Paging can leave the same button mounted below an entirely different list.
    if (!busy && pageOpener.current) {
      const opener = pageOpener.current;
      pageOpener.current = null;
      if (isCurrent() && (document.activeElement === opener || document.activeElement === document.body)) {
        focusAfter.current = null;
        focusHeading();
      }
    }
    const removed = focusAfter.current;
    if (removed && !removed.isConnected) {
      focusAfter.current = null;
      if (document.activeElement === document.body && isCurrent()) focusHeading();
    }
  });
  useEffect(() => {
    const cancel = (event: Event) => {
      if (event.type === 'pointerdown' || (event.target !== pageOpener.current && event.target !== document.body))
        pageOpener.current = null;
      if (event.type === 'pointerdown' || (event.target instanceof Node && !container.current?.contains(event.target)))
        focusAfter.current = null;
      if (event.type === 'pointerdown' || event.target !== document.body) restore.current = undefined;
    };
    document.addEventListener('focusin', cancel);
    document.addEventListener('pointerdown', cancel);
    return () => {
      document.removeEventListener('focusin', cancel);
      document.removeEventListener('pointerdown', cancel);
    };
  }, []);
  const admit = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isCurrent()) event.preventDefault();
  };
  const here = new URL(
    subjectHref({ id, label: page?.subject.label.text ?? '' }, locale).href,
    'https://rezics.invalid',
  );
  here.searchParams.set('context', context);
  if (realm) here.searchParams.set('realm', realm);
  const holder = parent?.href ?? here.pathname + here.search;
  function selection(statement: string): ArcReturn {
    const cursor = windowRead.accepted?.address.cursor;
    return parent
      ? { ...parent.selection, appearance: statement, ...(cursor ? { appearanceCursor: cursor } : {}) }
      : { stream: page!.stream!.key, statement, ...(cursor ? { cursor } : {}) };
  }
  function destination(href: string, statement: string) {
    if (!href.startsWith('/' + locale + '/subjects/')) return href;
    const url = new URL(href, 'https://rezics.invalid');
    url.searchParams.set('context', context);
    if (realm) url.searchParams.set('realm', realm);
    return withSubjectVisitReturn(
      url.pathname + url.search + url.hash,
      holder + arcReturnFragment(selection(statement)),
      locale,
    );
  }
  const operate = (operation: () => Promise<void> | undefined) => (event: MouseEvent<HTMLButtonElement>) => {
    if (!isCurrent() || busy) return;
    pageOpener.current = event.currentTarget;
    void operation();
  };
  const closeMember = (opened: Member) => {
    // A callback from a removed child must neither close the new child nor use an old heading fallback.
    if (!current() || memberRef.current !== opened || !opened.lease.current()) return;
    opened.lease.retire();
    memberRef.current = null;
    setMember(null);
    if (opened.trigger.isConnected) opened.trigger.focus();
    else focusHeading();
  };
  const setDetails = (key: string, open: boolean) => {
    setExpanded((rows) => {
      const next = new Set(rows);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  const conceal = (key: string) => {
    if (expanded.has(key)) setDetails(key, false);
    if (memberRef.current?.key !== key) return;
    memberRef.current.lease.retire();
    memberRef.current = null;
    setMember(null);
  };
  const openMember = (key: string, row: PartRow, trigger: HTMLButtonElement, keyboard: boolean, resume?: ArcReturn) => {
    if (!isCurrent() || busy || !row.summary) return;
    if (memberRef.current?.key === key) {
      closeMember(memberRef.current);
      return;
    }
    memberRef.current?.lease.retire();
    const opened: Member = {
      key,
      id: row.summary.id,
      label: row.summary.label?.value ?? '',
      trigger,
      keyboard,
      resume,
      lease: addressLease(() => current() && episode.current()),
    };
    memberRef.current = opened;
    setMember(opened);
  };
  useLayoutEffect(() => {
    const target = restore.current;
    if (!target || busy || !page || !isCurrent()) return;
    restore.current = undefined;
    if (document.activeElement !== document.body) return;
    const statement = arc ? target.appearance : target.statement;
    const row = page.rows.find((item) => item.statementId === statement);
    if (!row?.statement || spoilerLevel(row.statement) > settings.spoilerLevel) {
      focusHeading();
      return;
    }
    const item = container.current?.querySelector<HTMLElement>(`[data-arc-statement="${statement}"]`);
    if (!arc && target.appearance) {
      const trigger = item?.querySelector<HTMLButtonElement>('[data-arc-characters]');
      if (trigger) {
        openMember(`${version}:${row.holder}:${row.statementId}`, row, trigger, false, target);
        return;
      }
    }
    const targetLink = item?.querySelector<HTMLAnchorElement>('h3 a');
    if (targetLink) targetLink.focus();
    else focusHeading();
  });
  return (
    <div
      ref={container}
      onFocusCapture={(event) => {
        focusAfter.current = event.target;
      }}
      className={arc ? 'min-w-0' : 'min-w-0 space-y-4'}
      aria-busy={busy}
      data-slot={arc ? 'arc-appearance-window' : 'arc-outer-window'}
    >
      {renderHeading?.(page)}
      {busy && <p role="status">{m.candidate_loading({}, o)}</p>}
      {failure && (
        <div role="alert" className="space-y-3 rounded-lg border border-border p-4">
          <p>
            {failure.reason === 'withheld'
              ? m.arc_reader_withheld({}, o)
              : failure.reason === 'invalid'
                ? m.arc_reader_invalid({}, o)
                : page
                  ? m.arc_reader_next_unavailable({}, o)
                  : m.arc_reader_unavailable({}, o)}
          </p>
          {page && (
            <p>
              {failedAction()} · {m.arc_reader_prior_page({}, o)}
            </p>
          )}
          {failure.reason === 'unavailable' ? (
            <button type="button" className={button} disabled={busy} onClick={operate(windowRead.retry)}>
              {m.subject_section_retry({}, o)}
            </button>
          ) : windowRead.pending?.address.stream ? (
            <button type="button" className={button} disabled={busy} onClick={operate(windowRead.discover)}>
              {m.arc_reader_discover({}, o)}
            </button>
          ) : !arc ? (
            <SubjectRecovery {...{ id, locale, realm }} />
          ) : null}
        </div>
      )}
      {page && !page.stream && <p role="status">{m.arc_reader_unsupported({}, o)}</p>}
      {page?.stream && (
        <>
          <div
            role="status"
            className={page.caughtUp && page.rows.length ? 'sr-only' : 'text-sm text-muted-foreground'}
          >
            <span key={version} className="sr-only">
              {m.arc_reader_current_page({}, o)} · {streamLabel(page.stream)}
            </span>
            {!page.caughtUp && <p>{m.work_parts_pending({}, o)}</p>}
            {!page.rows.length && <p>{m.work_parts_empty({}, o)}</p>}
          </div>
          <SubjectListPreview
            key={version}
            locale={locale}
            count={page.rows.length}
            initiallyExpanded={!!resume}
            limit={page.next || windowRead.accepted?.address.cursor ? page.rows.length : 5}
            fullHref={undefined}
            label={page.stream.label.text || kindLabel(page.stream.kind)}
          >
            {(visible) => (
              <ul className="min-w-0 divide-y divide-border/70">
                {page.rows.slice(0, visible).map((row, index) => {
                  const headingId = `${rowId}-${index}`;
                  const key = `${version}:${row.holder}:${row.statementId}`;
                  if (!row.statement)
                    return (
                      <li key={key} className="py-4">
                        {m.arc_reader_withheld({}, o)}
                      </li>
                    );
                  const summary = row.summary;
                  const Link: PageLink = ({ href, ...props }) => (
                    <a {...props} href={destination(href, row.statementId)} onClick={admit} />
                  );
                  const inspected = expanded.has(key);
                  const chapters =
                    arc &&
                    summary?.type === 'wd:Q95074' &&
                    row.statement.rank !== 'deprecated' &&
                    spoilerLevel(row.statement) <= settings.spoilerLevel &&
                    characterChaptersHref(here.href, page.subject.type, summary.id, realm);
                  const cover = summary?.cover;
                  const image =
                    cover && 'withheld' in cover && cover.withheld && settings.suitability !== 'show'
                      ? undefined
                      : cover;
                  const memberWork =
                    !arc &&
                    page.subject.type === storyArcType &&
                    page.stream?.property === 'rezics:storyArc' &&
                    page.stream.direction === 'inverse' &&
                    summary;
                  const content = (
                    <div data-arc-statement={row.statementId} className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
                      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3">
                        {summary && image && (
                          <span className="row-span-2 pt-1">
                            <Cover
                              subject={{ id: summary.id, title: summary.label?.value ?? '', types: [summary.type] }}
                              cover={image}
                              suitability={settings.suitability}
                              size="xs"
                              decorative
                              src={coverSrc}
                            />
                          </span>
                        )}
                        <div className={cn('min-w-0', !image && 'col-span-2')}>
                          <h3 id={headingId} className="font-medium">
                            {summary ? (
                              <a
                                className="ui-touch-target inline-flex scroll-mt-32 scroll-mb-20 items-center gap-2 underline-offset-4 hover:underline"
                                lang={summary.label?.language}
                                href={destination(
                                  subjectHref({ id: summary.id, label: summary.label?.value ?? '' }, locale).href,
                                  row.statementId,
                                )}
                                onClick={admit}
                              >
                                {summary.label?.value || m.arc_reader_open({}, o)}
                              </a>
                            ) : row.statement.value.type !== 'value' ? (
                              <CandidateValue snak={row.statement} related={row.related} locale={locale} link={Link} />
                            ) : (
                              m.work_parts_unresolved({}, o)
                            )}
                          </h3>
                          <ArcRange {...{ row, page, locale }} link={Link} />
                        </div>
                        <div
                          className={cn(
                            'grid min-w-0 gap-1 [&>*]:justify-start [&>*]:px-0',
                            image ? 'col-start-2' : 'col-span-2',
                          )}
                        >
                          {chapters && (
                            <a
                              className={detailAction}
                              href={destination(chapters, row.statementId)}
                              aria-describedby={headingId}
                              onClick={admit}
                            >
                              {m.book_chapter_search_appearances({}, o)}
                            </a>
                          )}
                          {memberWork && (
                            <button
                              type="button"
                              className={detailAction}
                              disabled={busy}
                              aria-describedby={headingId}
                              aria-expanded={member?.key === key}
                              data-arc-characters
                              onClick={(event) => openMember(key, row, event.currentTarget, event.detail === 0)}
                            >
                              {m.arc_reader_characters({}, o)}
                            </button>
                          )}
                          <button
                            type="button"
                            className={detailAction}
                            aria-describedby={headingId}
                            aria-expanded={inspected}
                            disabled={busy}
                            onClick={() => {
                              if (isCurrent() && !busy) setDetails(key, !inspected);
                            }}
                          >
                            {m.arc_reader_inspect({}, o)}
                            <ChevronDown aria-hidden="true" className={inspected ? 'rotate-180' : undefined} />
                          </button>
                        </div>
                      </div>
                      {inspected && (
                        <section
                          aria-label={m.arc_reader_inspect({}, o)}
                          className="min-w-0 space-y-3 border-t border-border pt-4"
                        >
                          <ArcEvidence
                            {...{ row, page, locale }}
                            link={Link}
                            relation={page.stream && streamLabel(page.stream)}
                          />
                        </section>
                      )}
                      {member?.key === key && (
                        <MemberAppearances
                          key={key}
                          {...{ context, locale, realm, transport, settings }}
                          id={member.id}
                          arc={id}
                          parent={{ href: holder, selection: selection(row.statementId) }}
                          resume={member.resume}
                          label={member.label}
                          current={member.lease.current}
                          opened={member}
                          closeMember={() => closeMember(member)}
                          onRetire={() => {
                            if (memberRef.current !== member) return;
                            memberRef.current = null;
                            setMember(null);
                          }}
                        />
                      )}
                    </div>
                  );
                  return (
                    <li key={key} data-slot="story-arc-row" className="min-w-0 py-3">
                      <ArcDisclosure
                        level={settings.spoilerLevel}
                        required={spoilerLevel(row.statement)}
                        locale={locale}
                        current={isCurrent}
                        onConceal={() => conceal(key)}
                      >
                        {content}
                      </ArcDisclosure>
                    </li>
                  );
                })}
              </ul>
            )}
          </SubjectListPreview>
          {(windowRead.previous || (page.next && !failure) || restart) && (
            <div className="flex flex-wrap items-center gap-x-3">
              <VisitedPageNavigation
                section={m.arc_reader_pages({}, o)}
                locale={locale}
                current={windowRead.accepted?.address.cursor}
                offered={failure ? undefined : page.next}
                busy={busy}
                trail={{
                  page: windowRead.accepted?.address.cursor ? (windowRead.rank ?? null) : 1,
                  prior: windowRead.trail.map(({ cursor }) => cursor),
                }}
                onSelect={(cursor, direction, trigger) => {
                  if (!isCurrent()) return;
                  pageOpener.current = trigger;
                  if (direction === 'next') void windowRead.more();
                  else if (direction === 'first') void windowRead.start();
                  else void windowRead.back(cursor);
                }}
              />
              {!page.next && page.caughtUp && !failure && windowRead.accepted?.address.cursor && !!page.rows.length && (
                <p role="status">{m.arc_reader_complete({}, o)}</p>
              )}
              {restart && !windowRead.accepted?.address.cursor && (
                <button type="button" className={button} disabled={busy} onClick={operate(windowRead.start)}>
                  {m.work_parts_restart({}, o)}
                </button>
              )}
            </div>
          )}
          {windowRead.evicted && <p className="text-sm text-muted-foreground">{m.arc_reader_history_limit({}, o)}</p>}
          {page.streams.length > 1 && (
            <NativeDisclosure key={page.stream.key} label={m.subject_relations_more({}, o)}>
              <nav className="space-y-3" aria-label={m.work_parts_relation({}, o)}>
                {[...new Set(page.streams.map((stream) => stream.kind))].map((kind) => (
                  <div key={kind} className="space-y-1">
                    <p className="text-sm text-muted-foreground">{kindLabel(kind)}</p>
                    <div className="flex flex-wrap gap-2">
                      {page.streams
                        .filter((stream) => stream.kind === kind)
                        .map((stream) => (
                          <button
                            key={stream.key}
                            type="button"
                            className={cn(button, 'aria-pressed:bg-accent')}
                            aria-pressed={stream.key === page.stream?.key}
                            disabled={busy}
                            onClick={operate(() => windowRead.select(stream.key))}
                          >
                            {streamLabel(stream)}
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              </nav>
            </NativeDisclosure>
          )}
        </>
      )}
      {page && !page.stream && (
        <div className="flex flex-wrap items-center gap-x-3">
          <a
            className={linkClassName}
            href={contextHref(`${subjectHref({ id, label: page.subject.label.text }, locale).href}/details`, realm)}
            onClick={admit}
          >
            {m.subject_details({}, o)}
          </a>
        </div>
      )}
    </div>
  );
}

/** Keep visible content at the same position when prepared preferences replace a temporary reveal. */
function ArcDisclosure({
  level,
  required,
  locale,
  current,
  onConceal,
  children,
}: {
  level: Reader['spoilerLevel'];
  required: number;
  locale: string;
  current: () => boolean;
  onConceal: () => void;
  children: ReactNode;
}) {
  const gated = required > level;
  useLayoutEffect(() => {
    if (gated) onConceal();
  }, [gated, level]);
  const o = { locale: locale as never };
  return (
    <SpoilerBlur
      gated={gated}
      resetKey={level}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
      defer
      allowRehide
      canReveal={current}
      onOpenChange={(open) => {
        if (!open) onConceal();
      }}
    >
      <div className="space-y-2">{children}</div>
    </SpoilerBlur>
  );
}

function MemberAppearances(
  props: Omit<WindowProps, 'focusHeading'> & {
    label: string;
    opened: Member;
    closeMember: () => void;
    onRetire: () => void;
  },
) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (props.opened.keyboard && props.current() && document.activeElement === props.opened.trigger)
      heading.current?.focus();
    return () => {
      props.opened.lease.retire();
      props.onRetire();
    };
  }, []);
  const o = { locale: props.locale as never };
  return (
    <section
      aria-label={m.arc_reader_characters({}, o)}
      className="min-w-0 border-s-2 border-border ps-3"
      onKeyDown={(event) => {
        if (!event.defaultPrevented && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          props.closeMember();
        }
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <h4
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-32 font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.arc_reader_appearances({}, o)}
          {props.label && <span className="sr-only">{` · ${props.label}`}</span>}
        </h4>
        <button
          type="button"
          className={cn(detailAction, 'min-w-11 justify-center')}
          title={m.arc_reader_back({}, o)}
          onClick={props.closeMember}
        >
          <X className="size-4" aria-hidden />
          <span className="sr-only">{m.arc_reader_back({}, o)}</span>
        </button>
      </div>
      <ArcWindow {...props} focusHeading={() => heading.current?.focus()} />
    </section>
  );
}

type Facts = NonNullable<PartRow['statement']>['qualifiers'];
type EvidenceProps = { row: PartRow; page: Ready; locale: string; link: PageLink };
const inlineFact = (snak: Facts[number]) =>
  ['schema:position', 'rezics:firstPart', 'rezics:lastPart', 'wdt:P3831'].includes(snak.property.id);

function ArcRange(props: EvidenceProps) {
  const values = props.row.statement!.qualifiers.filter(inlineFact);
  const endpoint = (property: string) => {
    const matches = values.filter((snak) => snak.property.id === property);
    const value = matches[0]?.value;
    return matches.length === 1 && value?.type === 'value' && typeof value.content === 'string'
      ? value.content
      : undefined;
  };
  const first = endpoint('rezics:firstPart');
  const last = endpoint('rezics:lastPart');
  if (!first || !last) return <ArcFacts {...props} values={values} />;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      <span className="tabular-nums">{m.arc_reader_range({ first, last }, { locale: props.locale as never })}</span>
      <ArcFacts
        {...props}
        values={values.filter((snak) => !['rezics:firstPart', 'rezics:lastPart'].includes(snak.property.id))}
      />
    </div>
  );
}

function ArcFacts({ values, row, page, locale, link }: EvidenceProps & { values: Facts }) {
  if (!values.length) return null;
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {values.map((snak, index) => (
        <div key={index} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <dt className="text-muted-foreground" lang={page.labels[snak.property.id]?.lang ?? undefined}>
            {fieldLabel(
              {
                text: page.labels[snak.property.id]?.text ?? '',
                lang: page.labels[snak.property.id]?.lang ?? undefined,
              },
              locale,
            ).text || m.subject_value_unlabelled({}, { locale: locale as never })}
          </dt>
          <dd>
            <CandidateValue snak={snak} related={row.related} locale={locale} link={link} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ArcEvidence({ relation, ...props }: EvidenceProps & { relation: ReactNode }) {
  const { row, page, locale } = props;
  const o = { locale: locale as never };
  if (!row.statement || !page.stream) return null;
  const forward = page.stream.direction === 'forward';
  const holder = forward ? page.subject.label.text : row.summary?.label?.value;
  return (
    <>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <div>
          <dt className="text-muted-foreground">{m.character_relationships_holder({}, o)}</dt>
          <dd lang={(forward ? page.subject.label.lang : row.summary?.label?.language) ?? undefined}>
            {holder || m.work_parts_unresolved({}, o)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{m.work_parts_relation({}, o)}</dt>
          <dd>{relation}</dd>
        </div>
      </dl>
      <ArcFacts {...props} values={row.statement.qualifiers.filter((snak) => !inlineFact(snak))} />
      {!!row.statement.references.length && (
        <section className="space-y-2">
          <h4 className="text-sm font-medium">{m.sources_citations({}, o)}</h4>
          {row.statement.references.map((reference, index) => (
            <div key={index} className="border-s-2 ps-3">
              {reference.parts.length ? (
                <ArcFacts {...props} values={reference.parts} />
              ) : (
                <p>{m.value_reference_unavailable({}, o)}</p>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
