import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { cn } from '@rezics/ui/utils';
import { Cover } from '@rezics/ui/cover';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ExternalLink } from 'lucide-react';
import { coverSrc } from '../../../media/cover-src';
import { OverviewContext } from '../../pages/overview-context';
import { OverviewSection, OverviewSectionCount } from '../../pages/overview-section';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { countFromLinks } from '../../count';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { defaultReader, type Reader } from '../../../subject/reader';
import { SpoilerBlur } from '../../pages/values';
import { CandidateValue } from '../../pages/data';
import { contextHref } from '../../pages/context-navigation';
import { addressLease, type AddressLease } from '../../../session';
import { useArcLifetime } from './reading/use-lifetime';
import { useArcWindow } from './reading/use-window';
import { fieldLabel, spoilerLevel, type PageLink } from '../../pages/shared';
import type { PartRow } from '../work-parts';
import { storyArcType } from '../story-arc-profile';
import type { ArcAddress, ArcRead, ArcStream, ArcTransport } from './model';

const action = 'ui-control justify-start text-start';
const detailAction = cn(
  buttonVariants({ variant: 'ghost', size: 'sm' }),
  'ui-control-sm min-h-11 text-start text-muted-foreground aria-expanded:bg-accent',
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
  return (
    <OverviewSection
      ref={section}
      data-slot="story-arc-reader"
      headingId={headingId}
      title={m.arc_reader_title({}, o)}
      headingProps={{ ref: heading, tabIndex: -1 }}
      onFocusCapture={(event) => {
        focused.current = event.target;
      }}
    >
      {reading.available ? (
        <ArcWindow
          key={reading.key}
          {...props}
          settings={settings}
          current={reading.current}
          focusHeading={() => heading.current?.focus()}
        />
      ) : (
        <div className="space-y-3" role="status">
          <p>{m.arc_reader_unavailable({}, o)}</p>
          <SubjectRecovery {...props} />
        </div>
      )}
    </OverviewSection>
  );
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
  current: () => boolean;
  focusHeading: () => void;
};
type Member = {
  key: string;
  id: string;
  label: string;
  trigger: HTMLButtonElement;
  keyboard: boolean;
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
  current,
  focusHeading,
}: WindowProps) {
  const o = { locale: locale as never };
  const [selected, setSelected] = useState<string | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const memberRef = useRef<Member | null>(null);
  const origin = useRef<{ target: HTMLAnchorElement | null; lease: AddressLease } | null>(null);
  const focusAfter = useRef<Element | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const beforeReplace = () => {
    // Restore only focus which actually belonged to removed content; later interaction cancels it.
    const active = document.activeElement;
    focusAfter.current = active && container.current?.contains(active) ? active : null;
    memberRef.current?.lease.retire();
    memberRef.current = null;
    origin.current = null;
    setMember(null);
    setSelected(null);
  };
  const base: ArcAddress = { id, context, ...(arc ? { arc } : {}) };
  const rowId = useId();
  const inSubject = useContext(OverviewContext)?.subject === id;
  const windowRead = useArcWindow({ base, initial, transport, current, beforeReplace });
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
  const restart = windowRead.accepted?.address.cursor || failure || !page?.caughtUp;
  const isCurrent = () => current() && episode.current();
  const callbacks = useRef({ current: isCurrent, focusHeading });
  callbacks.current = { current: isCurrent, focusHeading };
  useLayoutEffect(() => {
    if (origin.current && !origin.current.target?.isConnected) origin.current.target = null;
    const removed = focusAfter.current;
    if (removed && !removed.isConnected) {
      focusAfter.current = null;
      if (document.activeElement === document.body && isCurrent()) focusHeading();
    }
  });
  useEffect(() => {
    const restore = () => {
      const intent = origin.current;
      origin.current = null;
      if (!intent || !callbacks.current.current() || !intent.lease.current()) return;
      if (
        intent.target?.isConnected &&
        (document.activeElement === intent.target || document.activeElement === document.body)
      )
        intent.target.focus();
      else if (!intent.target?.isConnected && document.activeElement === document.body)
        callbacks.current.focusHeading();
    };
    const cancel = (event: Event) => {
      if (event.type === 'pointerdown' || (event.target instanceof Node && !container.current?.contains(event.target)))
        focusAfter.current = null;
      if (
        origin.current &&
        (event.type === 'pointerdown' || (event.target !== origin.current.target && event.target !== document.body))
      )
        origin.current = null;
    };
    window.addEventListener('focus', restore);
    document.addEventListener('focusin', cancel);
    document.addEventListener('pointerdown', cancel);
    return () => {
      window.removeEventListener('focus', restore);
      document.removeEventListener('focusin', cancel);
      document.removeEventListener('pointerdown', cancel);
      origin.current = null;
    };
  }, []);
  const returnFocus = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isCurrent()) {
      event.preventDefault();
      return;
    }
    if (event.detail === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey)
      origin.current = { target: event.currentTarget, lease: episode };
  };
  const Link: PageLink = (props) => <a {...props} target="_blank" rel="noopener" onClick={returnFocus} />;
  const href = (target: string, label: string) => contextHref(subjectHref({ id: target, label }, locale).href, realm);
  const operate = (operation: () => Promise<void> | undefined) => () => {
    if (!isCurrent() || busy) return;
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
  const inspect = (key: string) => {
    if (!isCurrent()) return;
    memberRef.current?.lease.retire();
    memberRef.current = null;
    setMember(null);
    setSelected((value) => (value === key ? null : key));
  };
  const conceal = (key: string) => {
    if (selected === key) setSelected(null);
    if (memberRef.current?.key !== key) return;
    memberRef.current.lease.retire();
    memberRef.current = null;
    setMember(null);
  };
  const openMember = (key: string, row: PartRow, event: MouseEvent<HTMLButtonElement>) => {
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
      trigger: event.currentTarget,
      keyboard: event.detail === 0,
      lease: addressLease(() => current() && episode.current()),
    };
    memberRef.current = opened;
    setSelected(key);
    setMember(opened);
  };
  return (
    <div
      ref={container}
      onFocusCapture={(event) => {
        focusAfter.current = event.target;
      }}
      className="min-w-0 space-y-4"
      aria-busy={busy}
      data-slot={arc ? 'arc-appearance-window' : 'arc-outer-window'}
    >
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
          <div className="flex flex-wrap gap-3">
            <button type="button" className={button} disabled={busy} onClick={operate(windowRead.retry)}>
              {m.subject_section_retry({}, o)}
            </button>
            <button type="button" className={button} disabled={busy} onClick={operate(windowRead.discover)}>
              {m.arc_reader_discover({}, o)}
            </button>
            <SubjectRecovery {...{ id, locale, realm }} />
          </div>
        </div>
      )}
      {page && !page.stream && <p role="status">{m.arc_reader_unsupported({}, o)}</p>}
      {page?.stream && (
        <>
          <div
            className={
              page.stream.key === 'forward:rezics:storyArc'
                ? 'sr-only'
                : 'flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1'
            }
          >
            {page.stream.key === 'inverse:rezics:storyArc' ? (
              <span className="font-medium">{m.subject_works({}, o)}</span>
            ) : (
              !arc && (
                <span className="font-medium" lang={page.stream.label.lang ?? undefined}>
                  {page.stream.label.text || kindLabel(page.stream.kind)}
                </span>
              )
            )}
            <OverviewSectionCount count={countFromLinks(page.count, page.rows.length)} locale={locale} />
          </div>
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
            limit={5}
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
                  const inspected = selected === key;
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
                    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                        {summary && image && (
                          <span className="shrink-0">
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
                        <div className="min-w-0 flex-1 basis-48 space-y-1">
                          <h3 id={headingId} className="font-medium">
                            {summary ? (
                              <a
                                className="ui-touch-target inline-flex items-center gap-2 underline-offset-4 hover:underline"
                                lang={summary.label?.language}
                                href={href(summary.id, summary.label?.value ?? '')}
                                target="_blank"
                                rel="noopener"
                                onClick={returnFocus}
                              >
                                {summary.label?.value || m.arc_reader_open({}, o)}
                                <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                              </a>
                            ) : row.statement.value.type !== 'value' ? (
                              <CandidateValue snak={row.statement} related={row.related} locale={locale} link={Link} />
                            ) : (
                              m.work_parts_unresolved({}, o)
                            )}
                          </h3>
                          <ArcFacts
                            {...{ row, page, locale }}
                            link={Link}
                            values={row.statement.qualifiers.filter(inlineFact)}
                          />
                        </div>
                        <div className="ms-auto flex flex-wrap gap-1">
                          <button
                            type="button"
                            className={detailAction}
                            aria-describedby={headingId}
                            aria-expanded={inspected}
                            disabled={busy}
                            onClick={() => inspect(key)}
                          >
                            {m.arc_reader_inspect({}, o)}
                          </button>
                          {memberWork && (
                            <button
                              type="button"
                              className={detailAction}
                              disabled={busy}
                              aria-describedby={headingId}
                              aria-expanded={member?.key === key}
                              onClick={(event) => openMember(key, row, event)}
                            >
                              {m.arc_reader_characters({}, o)}
                            </button>
                          )}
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
          {page.streams.length > 1 && (
            <NativeDisclosure label={m.subject_relations_more({}, o)}>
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
          {(windowRead.previous || page.next || restart) && (
            <nav className="flex flex-wrap items-center gap-3" aria-label={m.arc_reader_pages({}, o)}>
              {windowRead.previous && (
                <button type="button" className={button} disabled={busy} onClick={operate(windowRead.back)}>
                  {m.arc_reader_previous({}, o)}
                </button>
              )}
              {page.next && !failure && (
                <button type="button" className={button} disabled={busy} onClick={operate(windowRead.more)}>
                  {m.work_parts_more({}, o)}
                </button>
              )}
              {!page.next && page.caughtUp && !failure && windowRead.accepted?.address.cursor && !!page.rows.length && (
                <p role="status">{m.arc_reader_complete({}, o)}</p>
              )}
              {restart && (
                <button type="button" className={button} disabled={busy} onClick={operate(windowRead.start)}>
                  {m.work_parts_restart({}, o)}
                </button>
              )}
            </nav>
          )}
          {windowRead.evicted && <p className="text-sm text-muted-foreground">{m.arc_reader_history_limit({}, o)}</p>}
        </>
      )}
      {page && (!inSubject || !page.stream) && (
        <div className="flex flex-wrap items-center gap-x-3">
          <a
            className={linkClassName}
            href={contextHref(`${subjectHref({ id, label: page.subject.label.text }, locale).href}/details`, realm)}
            target="_blank"
            rel="noopener"
            onClick={returnFocus}
          >
            {m.subject_details({}, o)}
          </a>
          {!arc && <span className="text-sm text-muted-foreground">{m.arc_reader_return({}, o)}</span>}
        </div>
      )}
      {page && !failure && !page.stream && (
        <button type="button" className={button} disabled={busy} onClick={operate(windowRead.discover)}>
          {m.arc_reader_discover({}, o)}
        </button>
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
    <section aria-label={m.arc_reader_characters({}, o)} className="min-w-0 space-y-4 border-t border-border pt-4">
      <h4 ref={heading} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-ring">
        {m.arc_reader_appearances({}, o)}
        {props.label && ` · ${props.label}`}
      </h4>
      <button type="button" className={button} onClick={props.closeMember}>
        {m.arc_reader_back({}, o)}
      </button>
      <ArcWindow {...props} focusHeading={() => heading.current?.focus()} />
    </section>
  );
}

type Facts = NonNullable<PartRow['statement']>['qualifiers'];
type EvidenceProps = { row: PartRow; page: Ready; locale: string; link: PageLink };
const inlineFact = (snak: Facts[number]) =>
  ['schema:position', 'rezics:firstPart', 'rezics:lastPart', 'wdt:P3831'].includes(snak.property.id);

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
