import { cn } from '@rezics/ui/utils';
import {
  useId,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type MouseEvent,
} from 'react';
import { ArrowUpRight } from 'lucide-react';
import { pickText } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { subjectHref, subjectUrlForView } from '../../../subject/load-subject';
import { contextHref } from '../../pages/context-navigation';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { spoilerLevel } from '../../pages/shared';
import { SpoilerGate } from '../../pages/values';
import { profileSourceRecords } from '../music-reader';
import type { GameReaderAddress, GameReaderRead, GameReaderReady, GameReaderTransport, GameStatement } from './model';
import { WorkReadingProvider, useWorkReading, type WorkReadingPort } from '../work-reading-port';

import { action, linkClass } from './reading/controls';
import { WorkReleaseComparison } from './reading/comparison';
import { GameFact, GameEvidence } from './reading/evidence';
import { useEditionWindow } from './reading/window';
import { useReaderFocus } from './reading/focus';
import { EditionInspection, type EditionSelection } from './reading/edition';
import { RetiredReading, SafeNavigation } from './reading/recovery';
import { gameReaderReturnMessage, resolveGameReaderReturn } from './reading/return';
import type { GameClassificationReturn } from '../game-current-visit-descriptor';

type Props = GameReaderAddress & {
  locale: string;
  /** Embedded identity is supplied by the ordinary Subject frame; fact hierarchy is always compact. */
  compact?: boolean;
  realm?: string | undefined;
  source: object | string;
  reader: string | null;
  spoiler?: number | undefined;
  returnSelection?: GameClassificationReturn | undefined;
  transport: GameReaderTransport;
  initial?: GameReaderRead;
  refresh?: () => Promise<void>;
  reading?: WorkReadingPort;
};

const primaryProperties = new Set(['schema:gamePlatform', 'schema:inLanguage', 'schema:datePublished', 'wdt:P408']);

function workFactGroups(groups: GameReaderReady['groups'], compact: boolean) {
  if (!compact)
    return groups.map((group) => ({ ...group, secondary: group.id === 'credits' || group.id === 'relations' }));
  const primaryFields = groups.flatMap(({ fields }) =>
    fields.filter(({ property, statements }) => primaryProperties.has(property) && statements.length),
  );
  const secondary = groups.flatMap((group) => {
    const fields = group.fields.filter((field) => !primaryFields.includes(field));
    return fields.length ? [{ ...group, fields, secondary: true }] : [];
  });
  return primaryFields.length
    ? [{ id: 'facts' as const, fields: primaryFields, secondary: false }, ...secondary]
    : secondary;
}

/** Source and authority replacement retire the entire window, its cursors, reveal consent and focus intent. */
export function GameReader({ compact = false, ...props }: Props) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef<EventTarget | null>(null);
  const section = useRef<HTMLElement>(null);
  const keyboard = useRef(true);
  useEffect(() => {
    const pointer = () => {
      keyboard.current = false;
      focused.current = null;
    };
    const key = () => {
      keyboard.current = true;
      focused.current = section.current?.contains(document.activeElement) ? document.activeElement : null;
    };
    const moved = (event: FocusEvent) => {
      if (!section.current?.contains(event.target as Node)) focused.current = null;
    };
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('focusin', moved, true);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('focusin', moved, true);
    };
  }, []);
  const reading = useSubjectCommunityReading({
    source: props.source,
    reader: props.reader,
    spoiler: props.spoiler,
    descriptor: JSON.stringify([props.id, props.context, props.type, props.locale, props.realm, props.returnSelection]),
  });
  const returnKey = props.returnSelection ? JSON.stringify(props.returnSelection) : '';
  const returnFocus = useRef({ key: '', active: false });
  if (returnFocus.current.key !== returnKey) {
    const superseded = returnFocus.current.active;
    returnFocus.current = { key: returnKey, active: !!returnKey && !superseded };
  }
  useLayoutEffect(() => {
    const intent = returnFocus.current;
    if (!intent.active || intent.key !== returnKey) return;
    const cancel = () => {
      intent.active = false;
    };
    const focusMoved = (event: FocusEvent) => {
      if (event.target !== document.body && !section.current?.contains(event.target as Node)) cancel();
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('focusin', focusMoved, true);
    return () => {
      intent.active = false;
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('focusin', focusMoved, true);
    };
  }, [returnKey]);
  useLayoutEffect(() => {
    if (focused.current instanceof Element && !focused.current.isConnected && document.activeElement === document.body)
      heading.current?.focus();
  }, [reading.key, reading.available]);
  useLayoutEffect(() => {
    if (reading.available || !props.returnSelection) return;
    const intent = returnFocus.current;
    if (intent.active && intent.key === returnKey) {
      intent.active = false;
      heading.current?.focus();
    }
  }, [reading.key, reading.available, returnKey, props.returnSelection]);
  const o = { locale: props.locale as never };
  const port = useWorkReading(props.reading);
  return (
    <WorkReadingProvider port={port}>
      <section
        ref={section}
        data-slot="game-reader"
        aria-labelledby={id}
        className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
        onFocusCapture={(event) => {
          focused.current = keyboard.current ? event.target : null;
        }}
      >
        <h2 id={id} ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {compact ? m.game_reader_platforms_releases({}, o) : m.game_reader_overview_title({}, o)}
        </h2>
        {reading.available ? (
          <GameWindow
            key={reading.key}
            {...props}
            compact={compact}
            current={reading.isCurrent}
            focusHeading={() => heading.current?.focus()}
            focusAssertion={(statement) => {
              const target = [
                ...(section.current?.querySelectorAll<HTMLElement>('[data-game-current-assertion]') ?? []),
              ].find((node) => node.dataset.gameCurrentAssertion === statement);
              if (!target) return false;
              target.focus();
              return true;
            }}
            returnFocusActive={() => returnFocus.current.active && returnFocus.current.key === returnKey}
            completeReturnFocus={() => {
              returnFocus.current.active = false;
            }}
          />
        ) : (
          <>
            {props.returnSelection ? <p role="status">{m.game_visit_selection_unavailable({}, o)}</p> : null}
            <RetiredReading {...props} />
          </>
        )}
      </section>
    </WorkReadingProvider>
  );
}

function GameWindow({
  id,
  context,
  type,
  locale,
  realm,
  reader,
  spoiler = 0,
  returnSelection,
  transport,
  compact = false,
  initial,
  current,
  focusHeading,
  focusAssertion,
  returnFocusActive,
  completeReturnFocus,
}: Props & {
  current: () => boolean;
  focusHeading: () => void;
  focusAssertion: (statement: string) => boolean;
  returnFocusActive: () => boolean;
  completeReturnFocus: () => void;
}) {
  const o = { locale: locale as never };
  const [selected, setSelected] = useState<EditionSelection | undefined>(undefined);
  const focus = useReaderFocus(current, focusHeading);
  const window = useEditionWindow({
    address: { id, context, type },
    initial,
    transport,
    current,
    replaced: () => {
      setSelected(undefined);
      focus.clearDestination();
    },
  });
  const { page, failure, busy } = window;
  const [expandedEditionRevision, setExpandedEditionRevision] = useState<number>();
  const visibleEditions =
    compact && expandedEditionRevision !== window.revision ? page?.editions.slice(0, 3) : page?.editions;
  const InspectionTools = compact ? 'details' : 'div';
  const request = (operation: () => Promise<boolean>) => (event: MouseEvent<HTMLButtonElement>) => {
    void focus.request(event, operation);
  };
  const Link = (props: ComponentProps<'a'>) => (
    <a
      {...props}
      href={contextHref(props.href ?? '', realm)}
      className={props.className ?? linkClass}
      target="_blank"
      rel="noopener"
      onClick={focus.navigate}
    />
  );
  const label = page ? pickText(page.public.subject.labels, locale) : undefined;
  const base = subjectHref({ id, label: label?.text ?? '' }, locale);
  const groups = {
    facts: m.game_profile_facts({}, o),
    classification: m.game_profile_classification({}, o),
    credits: m.game_profile_credits({}, o),
    relations: m.game_profile_relations({}, o),
  };
  const unsupported = {
    platform: m.game_reader_platform({}, o),
    engine: m.game_reader_engine({}, o),
    language: m.game_reader_language({}, o),
    status: m.game_reader_status({}, o),
  };
  const gate = (statement: GameStatement, body: ReactNode) =>
    spoilerLevel(statement) > spoiler ? (
      <SpoilerGate unmountOnHide label={m.thread_reveal_spoiler({}, o)} hideLabel={m.subject_spoiler_hide({}, o)}>
        {body}
      </SpoilerGate>
    ) : (
      body
    );
  const returnState = returnSelection
    ? resolveGameReaderReturn({ id, context, type, locale, realm, reader, spoiler }, returnSelection, page, failure)
    : undefined;
  const [missingReturnTarget, setMissingReturnTarget] = useState(false);
  const returnKey = returnSelection ? JSON.stringify(returnSelection) : '';
  const settledReturn = useRef('');
  useLayoutEffect(() => {
    const selection = returnSelection;
    if (
      !selection ||
      settledReturn.current === returnKey ||
      !returnFocusActive() ||
      !current() ||
      !returnState ||
      returnState.kind === 'pending'
    )
      return;
    if (returnState.kind === 'current') {
      const isFocused = selection.focus === 'keyboard' && focusAssertion(returnState.statement.id);
      if (!isFocused && selection.focus === 'keyboard') {
        setMissingReturnTarget(true);
        focusHeading();
      }
      // A pointer return selects the current row without moving focus.
    } else {
      focusHeading();
    }
    settledReturn.current = returnKey;
    completeReturnFocus();
  }, [page, failure, returnKey, returnState?.kind, returnState?.kind === 'current' ? returnState.statement.id : '']);
  const factSections =
    page &&
    workFactGroups(page.groups, compact).map((group) => {
      const content = (
        <section
          key={`${group.id}:${group.secondary}:${window.revision}`}
          className="min-w-0 space-y-3"
          data-game-fact-group={group.id}
        >
          <h3 className={compact ? 'sr-only' : 'font-semibold'}>{groups[group.id]}</h3>
          <dl className="grid min-w-0 gap-x-6 gap-y-4 sm:grid-cols-2">
            {group.fields.map((field) => (
              <div key={field.property} className="min-w-0 border-t border-border/70 pt-3">
                <dt className="text-sm text-muted-foreground" lang={field.label.lang ?? undefined}>
                  {field.label.text || m.subject_value_unlabelled({}, o)}
                </dt>
                <dd className="mt-1 min-w-0 space-y-3">
                  {!field.statements.length ? <p>{m.release_fidelity_date_absent({}, o)}</p> : null}
                  {field.statements.map((statement) => (
                    <div key={statement.id} className="min-w-0">
                      {gate(
                        statement,
                        <div
                          tabIndex={-1}
                          data-game-current-assertion={statement.id}
                          data-current-return-selection={
                            returnState?.kind === 'current' && returnState.statement.id === statement.id
                              ? ''
                              : undefined
                          }
                          className={
                            returnState?.kind === 'current' && returnState.statement.id === statement.id
                              ? 'rounded-sm '
                              : undefined
                          }
                        >
                          <GameFact
                            statement={statement}
                            page={page}
                            related={page.public.related}
                            locale={locale}
                            date={field.date}
                            compact={compact}
                            link={Link}
                          />
                        </div>,
                      )}
                    </div>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      );
      const section = group.secondary ? (
        <details
          key={group.id}
          data-game-extra-group={group.id}
          open={
            (returnState?.kind === 'current' &&
              group.fields.some((field) =>
                field.statements.some((statement) => statement.id === returnState.statement.id),
              )) ||
            undefined
          }
          className="min-w-0 border-t border-border pt-3"
        >
          <summary className={`${action} cursor-pointer font-medium`}>{groups[group.id]}</summary>
          <div className="pt-3">{content}</div>
        </details>
      ) : (
        content
      );
      return { section, secondary: group.secondary };
    });
  const failureNotice =
    failure && !failure.ok ? (
      <div role="alert" className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
        <p>
          {failure.reason === 'restart'
            ? m.game_reader_window_restart({}, o)
            : failure.reason === 'withheld'
              ? m.game_reader_withheld({}, o)
              : failure.reason === 'invalid'
                ? m.game_reader_invalid({}, o)
                : m.game_reader_unavailable({}, o)}
        </p>
        <button
          type="button"
          className={cn(buttonVariants({ variant: 'outline' }), action)}
          disabled={busy}
          onClick={request(failure.reason === 'restart' ? window.start : window.retry)}
        >
          {failure.reason === 'restart' ? m.game_reader_refresh({}, o) : m.album_tracks_retry({}, o)}
        </button>
      </div>
    ) : null;
  return (
    <div className="min-w-0 space-y-5" aria-busy={busy}>
      {busy ? <p role="status">{m.candidate_loading({}, o)}</p> : null}
      {missingReturnTarget ? (
        <p role="status">{m.game_visit_selection_changed({}, o)}</p>
      ) : returnState && returnState.kind !== 'current' && returnState.kind !== 'pending' ? (
        <p role="status">{gameReaderReturnMessage(returnState.kind, o)}</p>
      ) : null}
      {!page ? <SafeNavigation id={id} locale={locale} realm={realm} /> : null}
      {!page ? failureNotice : null}
      {page ? (
        <div className="space-y-5">
          {!compact ? (
            <div className="min-w-0 space-y-2 rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
              <p className="break-words text-lg font-semibold">
                <span lang={page.grain.lang ?? undefined}>{page.grain.text}</span> ·{' '}
                <span lang={label?.lang ?? undefined}>{label?.text}</span>
              </p>
              {pickText(page.public.subject.descriptions, locale).text ? (
                <p
                  lang={pickText(page.public.subject.descriptions, locale).lang ?? undefined}
                  className="break-words text-muted-foreground"
                >
                  {pickText(page.public.subject.descriptions, locale).text}
                </p>
              ) : null}
            </div>
          ) : null}
          {page.public.viewerActions?.state === 'unavailable' ? (
            <p role="status">{m.game_reader_advice_unavailable({}, o)}</p>
          ) : null}
          {!page.admitted ? (
            <p role="status">{m.game_reader_unsupported({}, o)}</p>
          ) : (
            <>
              <section
                aria-label={m.game_profile_facts({}, o)}
                data-slot="game-work-facts"
                className="min-w-0 space-y-4"
              >
                {!page.groups.length ? <p>{m.game_reader_empty({}, o)}</p> : null}
                {factSections?.filter(({ secondary }) => !compact || !secondary).map(({ section }) => section)}
              </section>
              <details
                data-slot="game-release-destination"
                open={compact || undefined}
                className="min-w-0 border-y border-border"
              >
                <summary className="cursor-pointer py-3 text-lg font-semibold tracking-tight">
                  {compact ? m.game_reader_releases({}, o) : m.subject_editions({}, o)}
                </summary>
                <section
                  key={window.revision}
                  aria-label={m.subject_editions({}, o)}
                  className="min-w-0 space-y-3 pb-4"
                  data-slot="game-editions"
                >
                  {busy ? (
                    <p role="status">{m.candidate_loading({}, o)}</p>
                  ) : failure ? (
                    failureNotice
                  ) : !page.editionsAdmitted ? (
                    <p role="status">{m.game_reader_editions_unsupported({}, o)}</p>
                  ) : (
                    <>
                      {!page.editions.length ? <p>{m.game_reader_editions_empty({}, o)}</p> : null}
                      <ul className="min-w-0 divide-y divide-border/70">
                        {visibleEditions?.map((row) => {
                          const summary = row.summary;
                          const title = summary?.label;
                          const statement = row.assertion;
                          const card =
                            page.workReleaseCards?.state === 'available'
                              ? page.workReleaseCards.cards.find(
                                  (candidate) =>
                                    candidate.subject === row.subject && candidate.membership.id === row.statement,
                                )
                              : undefined;
                          const related = Object.fromEntries(
                            Object.entries(row.related ?? {}).map(([key, item]) => [
                              key,
                              {
                                type: item.type,
                                labels: item.label ? { [item.label.language]: item.label.value } : {},
                              },
                            ]),
                          );
                          const body = (
                            <>
                              {summary && title?.value && statement && page.editionTypes.includes(summary.type) ? (
                                <Link
                                  href={subjectHref({ id: summary.id, label: title.value }, locale).href}
                                  lang={title.language}
                                  className="inline-flex min-h-11 max-w-full items-center gap-2 py-1 text-base font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:text-lg"
                                >
                                  <span className="min-w-0 break-words">{title.value}</span>
                                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                                </Link>
                              ) : (
                                <p className="rounded-md bg-muted/30 p-3">{m.work_parts_unresolved({}, o)}</p>
                              )}
                              <InspectionTools className="min-w-0 space-y-2 text-sm">
                                {compact && (
                                  <summary className="w-fit cursor-pointer py-1 text-muted-foreground">
                                    {m.subject_details({}, o)}
                                  </summary>
                                )}
                                {summary && title?.value && statement && page.editionTypes.includes(summary.type) && (
                                  <Link
                                    href={subjectUrlForView(
                                      subjectHref({ id: summary.id, label: title.value }, locale),
                                      'release',
                                    )}
                                  >
                                    {m.game_reader_release_detail({}, o)}
                                  </Link>
                                )}
                                <button
                                  type="button"
                                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                                  onClick={(event) => {
                                    if (current())
                                      setSelected({
                                        page,
                                        row,
                                        opener: event.currentTarget,
                                        keyboard: event.detail === 0,
                                      });
                                  }}
                                >
                                  {m.game_reader_inspect({}, o)}
                                </button>
                                {statement ? (
                                  <GameEvidence
                                    statement={statement}
                                    page={page}
                                    related={related}
                                    locale={locale}
                                    link={Link}
                                  />
                                ) : (
                                  <p>{m.game_reader_assertion_unavailable({}, o)}</p>
                                )}
                                {selected && selected.page === page && selected.row === row ? (
                                  <EditionInspection
                                    selection={selected}
                                    page={page}
                                    locale={locale}
                                    current={current}
                                    link={Link}
                                    close={() => setSelected(undefined)}
                                  />
                                ) : null}
                                {card ? (
                                  <WorkReleaseComparison card={card} page={page} locale={locale} link={Link} />
                                ) : null}
                              </InspectionTools>
                            </>
                          );
                          return (
                            <li
                              key={`${row.subject}:${row.statement}`}
                              data-slot="game-release-membership"
                              className="min-w-0 py-2"
                            >
                              {statement ? gate(statement, body) : body}
                            </li>
                          );
                        })}
                      </ul>
                      {page.workReleaseCards?.state !== 'available' ? (
                        <div role="status" className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
                          <p>{m.game_reader_compare_unavailable({}, o)}</p>
                          <button
                            type="button"
                            className={cn(buttonVariants({ variant: 'outline' }), action)}
                            disabled={busy}
                            onClick={request(window.retry)}
                          >
                            {m.album_tracks_retry({}, o)}
                          </button>
                        </div>
                      ) : null}
                      {visibleEditions && visibleEditions.length < page.editions.length && (
                        <button
                          className={linkClass}
                          type="button"
                          onClick={() => setExpandedEditionRevision(window.revision)}
                        >
                          {m.game_reader_show_releases({}, o)}
                        </button>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {page.next
                          ? m.game_reader_more_available({}, o)
                          : page.caughtUp
                            ? m.game_reader_window_complete({}, o)
                            : m.work_parts_pending({}, o)}
                      </p>
                      {!page.caughtUp && page.next ? <p role="status">{m.work_parts_pending({}, o)}</p> : null}
                      {page.next ? (
                        <button
                          type="button"
                          className={cn(buttonVariants({ variant: 'outline' }), action)}
                          disabled={busy}
                          onClick={request(() => window.next(page.next!))}
                        >
                          {m.work_parts_more({}, o)}
                        </button>
                      ) : null}
                    </>
                  )}
                </section>
              </details>
            </>
          )}
          <details
            data-slot="game-reading-details"
            className="min-w-0 space-y-4 border-t border-border pt-3"
            open={
              (compact &&
                returnState?.kind === 'current' &&
                !primaryProperties.has(returnState.statement.property.id)) ||
              undefined
            }
          >
            <summary className={`${action} cursor-pointer`}>{m.literary_reader_about_reading({}, o)}</summary>
            {compact && factSections?.filter(({ secondary }) => secondary).map(({ section }) => section)}
            {page.unsupported.length > 0 && (
              <p role="status">
                {m.game_reader_missing({ fields: page.unsupported.map((kind) => unsupported[kind]).join(', ') }, o)}
              </p>
            )}
            {page.editionsAdmitted && (
              <p className="text-sm text-muted-foreground">
                {m.game_reader_editions_scope({}, o)} {m.game_reader_total_unknown({}, o)}
              </p>
            )}
            <details className="min-w-0 border-t border-border pt-3">
              <summary className={`${action} cursor-pointer`}>{m.subject_sources({}, o)}</summary>
              <section className="space-y-2">
                <h3 className="font-semibold">{m.music_reader_source_evidence({}, o)}</h3>
                <p>{m.music_reader_source_editorial({}, o)}</p>
                <ul>
                  {profileSourceRecords(page.public.subject).map((source, index) => (
                    <li key={index}>
                      {/^https?:\/\//.test(source.url) ? (
                        <Link className={linkClass} href={source.url}>
                          {source.name}
                        </Link>
                      ) : (
                        source.name
                      )}
                      {source.attribution ? <p>{source.attribution}</p> : null}
                      {source.licence ? <p>{source.licence.id}</p> : null}
                    </li>
                  ))}
                </ul>
              </section>
            </details>
            <nav className="flex flex-wrap gap-x-4" aria-label={m.game_reader_fallback({}, o)}>
              <Link className={linkClass} href={subjectUrlForView(base, 'details')}>
                {m.game_reader_fallback({}, o)}
              </Link>
              <Link className={linkClass} href={subjectUrlForView(base, 'edit')}>
                {m.facts_title({}, o)}
              </Link>
              {page.admitted ? (
                <Link className={linkClass} href={subjectUrlForView(base, 'game')}>
                  {m.game_reader_correct({}, o)}
                </Link>
              ) : null}
              <Link className={linkClass} href={subjectUrlForView(base, 'relations')}>
                {m.subject_relations({}, o)}
              </Link>
            </nav>
            <p className="text-sm text-muted-foreground">{m.game_reader_scope({}, o)}</p>
            <p className="text-sm text-muted-foreground">{m.game_reader_return({}, o)}</p>
            <div className="rounded-lg border border-border p-3 space-y-2" data-slot="game-window-address">
              <p>
                {busy
                  ? m.game_reader_requested({}, o)
                  : failure
                    ? m.game_reader_failed_address({}, o)
                    : m.game_reader_current_address({}, o)}
              </p>
              <p className="text-sm">
                <code>{window.requested.cursor ?? m.game_reader_first_window({}, o)}</code>
              </p>
              <nav className="flex flex-wrap gap-3" aria-label={m.subject_editions({}, o)}>
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                  disabled={busy || !window.previous}
                  onClick={request(window.back)}
                >
                  {m.game_reader_previous({}, o)}
                </button>
                <button
                  type="button"
                  className={cn(buttonVariants({ variant: 'outline' }), action)}
                  disabled={busy}
                  onClick={request(window.start)}
                >
                  {m.game_reader_start({}, o)}
                </button>
              </nav>
            </div>
            <button
              type="button"
              className={cn(buttonVariants({ variant: 'outline' }), action)}
              disabled={busy}
              onClick={request(window.start)}
            >
              {m.game_reader_refresh({}, o)}
            </button>
          </details>
        </div>
      ) : null}
    </div>
  );
}
