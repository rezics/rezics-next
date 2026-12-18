import { ChevronDown } from 'lucide-react';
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
import { pickText } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../../paraglide/messages.js';
import { subjectHref, subjectUrlForView } from '../../../subject/load-subject';
import { contextHref } from '../../pages/context-navigation';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { FactRows } from '../../pages/fact-rows';
import { spoilerLevel } from '../../pages/shared';
import { SpoilerBlur } from '../../pages/values';
import { profileSourceRecords } from '../music-reader';
import { SourceRecordList } from '../source-record-list';
import type { GameReaderAddress, GameReaderRead, GameReaderTransport, GameReaderField, GameStatement } from './model';
import { WorkReadingProvider, useWorkReading, type WorkReadingPort } from '../work-reading-port';

import { action, linkClass } from './reading/controls';
import { WorkReleaseComparison } from './reading/comparison';
import { GameFact, GameEvidence } from './reading/evidence';
import { useEditionWindow } from './reading/window';
import { GameExternalLinks } from './reading/external';
import { useReaderFocus } from './reading/focus';
import { EditionInspection, type EditionSelection } from './reading/edition';
import { RetiredReading, SafeNavigation } from './reading/recovery';
import { gameReaderReturnMessage, resolveGameReaderReturn } from './reading/return';
import { GameLeadMediaContext } from './reading/lead';
import { GameOverviewRequirements } from './reading/requirements';
import { GameEditionPreview, GameExpansionPreview } from './reading/related';
import type { GameClassificationReturn } from '../game-current-visit-descriptor';
import {
  GameDestination,
  GameFactRow,
  GameLeadContext,
  GameLeadFactRows,
  type GameDestinations,
} from './reading/presentation';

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
  /** The page's existing header and About/Summary mounts. */
  lead?: ReactNode;
  media?: ReactNode;
  about?: ReactNode;
  community?: ReactNode;
  visitHref?: string | undefined;
  destinations?: GameDestinations;
};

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
  const readerHeading = (
    <h2 id={id} ref={heading} data-game-reader-heading="" tabIndex={-1} className="text-xl font-semibold">
      {props.about ? m.game_profile_facts({}, o) : m.game_reader_overview_title({}, o)}
    </h2>
  );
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
        {reading.available ? (
          <GameWindow
            key={reading.key}
            {...props}
            compact={compact}
            readerHeading={readerHeading}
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
            {props.lead}
            {props.about}
            {props.community}
            {readerHeading}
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
  lead,
  media,
  about,
  community,
  visitHref,
  destinations,
  readerHeading,
  initial,
  current,
  focusHeading,
  focusAssertion,
  returnFocusActive,
  completeReturnFocus,
}: Props & {
  readerHeading: ReactNode;
  current: () => boolean;
  focusHeading: () => void;
  focusAssertion: (statement: string) => boolean;
  returnFocusActive: () => boolean;
  completeReturnFocus: () => void;
}) {
  const o = { locale: locale as never };
  const inspectionId = useId();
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
  const sources = page ? profileSourceRecords(page.public.subject) : [];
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
  const gate = (statement: GameStatement, body: ReactNode, inspection?: EditionSelection) =>
    spoilerLevel(statement) > spoiler ? (
      <SpoilerBlur
        key={statement.id}
        resetKey={spoiler}
        defer
        label={m.thread_reveal_spoiler({}, o)}
        hideLabel={m.subject_spoiler_hide({}, o)}
        canReveal={current}
        onOpenChange={(open) => {
          if (!open && inspection) setSelected(undefined);
        }}
      >
        {body}
      </SpoilerBlur>
    ) : (
      body
    );
  const returnState = returnSelection
    ? resolveGameReaderReturn({ id, context, type, locale, realm, reader, spoiler }, returnSelection, page, failure)
    : undefined;
  const [missingReturnTarget, setMissingReturnTarget] = useState(false);
  const returnKey = returnSelection ? JSON.stringify(returnSelection) : '';
  const settledReturn = useRef('');
  // A prepared selection can be ready on mount, before the parent attaches the section and binds the reading.
  useEffect(() => {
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
  const expansion = compact
    ? page?.groups
        .find(({ id }) => id === 'relations')
        ?.fields.find(({ property }) => property === 'rezics:expansionCounterpart')
    : undefined;
  const renderField = (field: GameReaderField) =>
    page && (
      <GameFactRow
        key={field.property}
        property={field.property}
        label={field.label.text || m.subject_value_unlabelled({}, o)}
        labelLang={field.label.lang ?? undefined}
        href={compact ? destinations?.details : undefined}
      >
        {!field.statements.length ? <p>{m.release_fidelity_date_absent({}, o)}</p> : null}
        {field.statements.map((statement) => (
          <div key={statement.id} className="min-w-0">
            {gate(
              statement,
              <div
                tabIndex={-1}
                data-game-current-assertion={statement.id}
                data-current-return-selection={
                  returnState?.kind === 'current' && returnState.statement.id === statement.id ? '' : undefined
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
                  link={Link}
                />
              </div>,
            )}
          </div>
        ))}
      </GameFactRow>
    );
  const editionSection = page?.admitted ? (
    <div data-slot="game-release-options" className="min-w-0 space-y-2">
      {community ? (
        <>
          <h2 className="text-xl font-semibold">{m.subject_editions({}, o)}</h2>
          <GameEditionPreview page={page} locale={locale} realm={realm} href={destinations?.editions} />
        </>
      ) : null}
      {destinations?.editions ? (
        <GameDestination href={destinations.editions} target="_blank" rel="noopener" onClick={focus.navigate}>
          {m.subject_section_more({ label: m.subject_editions({}, o) }, o)}
        </GameDestination>
      ) : null}
      <details data-slot="game-release-destination" className="group/editions min-w-0 border-y border-border">
        <NativeDisclosureSummary className="flex min-h-11 items-center justify-between gap-3 py-3 text-base font-semibold wrap-anywhere">
          {m.subject_editions({}, o)}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/editions:rotate-180" />
        </NativeDisclosureSummary>
        <section
          key={window.revision}
          aria-label={m.subject_editions({}, o)}
          className="min-w-0 space-y-4 border-t border-border py-4"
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
              {page.workReleaseCards?.state !== 'available' ? (
                <div role="status" className="space-y-3 rounded-md bg-muted/30 p-3">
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
              {!page.editions.length ? <p>{m.game_reader_editions_empty({}, o)}</p> : null}
              <ul className="min-w-0 divide-y divide-border border-y border-border">
                {page.editions.map((row) => {
                  const summary = row.summary;
                  const title = summary?.label;
                  const statement = row.assertion;
                  const card =
                    page.workReleaseCards?.state === 'available'
                      ? page.workReleaseCards.cards.find(
                          (candidate) => candidate.subject === row.subject && candidate.membership.id === row.statement,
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
                  const destination =
                    summary &&
                    title?.value &&
                    statement &&
                    summary.id === row.subject &&
                    page.editionTypes.includes(summary.type)
                      ? subjectHref({ id: summary.id, label: title.value }, locale)
                      : undefined;
                  const inspection = selected?.page === page && selected.row === row ? selected : undefined;
                  const body = (
                    <>
                      {destination && title ? (
                        <h3 className="min-w-0">
                          <GameDestination
                            className="w-full text-lg leading-snug text-foreground wrap-anywhere"
                            href={contextHref(destination.href, realm)}
                            lang={title.language}
                            target="_blank"
                            rel="noopener"
                            onClick={focus.navigate}
                          >
                            <span className="min-w-0">{title.value}</span>
                          </GameDestination>
                        </h3>
                      ) : (
                        <p className="text-sm text-muted-foreground">{m.work_parts_unresolved({}, o)}</p>
                      )}
                      {card ? (
                        <WorkReleaseComparison card={card} page={page} locale={locale} link={Link} spoiler={spoiler} />
                      ) : null}
                      <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
                        {destination && (
                          <Link
                            className="inline-flex ui-touch-target min-h-9 max-w-full items-center text-sm font-medium text-primary underline-offset-4 wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:pointer-fine:min-h-8"
                            href={subjectUrlForView(destination, 'release')}
                          >
                            {m.game_reader_release_detail({}, o)}
                          </Link>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-expanded={!!inspection}
                          aria-controls={inspection ? inspectionId : undefined}
                          className="ui-control-sm justify-start text-start"
                          onClick={(event) => {
                            if (!current()) return;
                            setSelected(
                              inspection
                                ? undefined
                                : {
                                    page,
                                    row,
                                    opener: event.currentTarget,
                                    keyboard: event.detail === 0,
                                  },
                            );
                          }}
                        >
                          {m.game_reader_inspect({}, o)}
                        </Button>
                      </div>
                      {inspection && (
                        <EditionInspection
                          panelId={inspectionId}
                          selection={inspection}
                          page={page}
                          locale={locale}
                          current={current}
                          link={Link}
                          close={() => setSelected(undefined)}
                        />
                      )}
                      {statement ? (
                        <GameEvidence statement={statement} page={page} related={related} locale={locale} link={Link} />
                      ) : (
                        <p>{m.game_reader_assertion_unavailable({}, o)}</p>
                      )}
                    </>
                  );
                  return (
                    <li
                      key={`${row.subject}:${row.statement}`}
                      data-slot="game-release-membership"
                      className="@container/edition min-w-0 space-y-2 py-3 wrap-anywhere [&_a]:min-h-11 [&_summary]:min-h-11 md:pointer-fine:[&_a]:min-h-8 md:pointer-fine:[&_summary]:min-h-8"
                    >
                      {statement ? gate(statement, body, inspection) : body}
                    </li>
                  );
                })}
              </ul>
              {!page.caughtUp ? (
                <p role="status">{m.work_parts_pending({}, o)}</p>
              ) : !page.next ? (
                <p className="text-sm text-muted-foreground">{m.game_reader_window_complete({}, o)}</p>
              ) : null}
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
    </div>
  ) : null;
  const header = lead ? (
    <GameLeadMediaContext value={page?.admitted ? media : null}>
      <GameLeadContext
        value={
          page?.admitted ? (
            <GameLeadFactRows
              page={page}
              locale={locale}
              spoiler={spoiler}
              link={Link}
              destinations={destinations}
            />
          ) : null
        }
      >
        {lead}
      </GameLeadContext>
    </GameLeadMediaContext>
  ) : null;
  return (
    <div className="min-w-0 space-y-6" aria-busy={busy}>
      {page?.admitted &&
      page.destinationFields?.length &&
      !page.public.account &&
      page.public.subject.id === id &&
      page.public.subject.context === context &&
      page.public.subject.type === type ? (
        <GameExternalLinks
          subject={page.public.subject}
          fields={page.destinationFields}
          locale={locale}
          current={current}
        >
          {header}
        </GameExternalLinks>
      ) : (
        header
      )}
      <div
        className={cn(
          'min-w-0 space-y-6',
          community && 'lg:grid lg:grid-cols-[minmax(0,1.97fr)_minmax(15rem,1fr)] lg:items-start lg:gap-4 lg:space-y-0',
        )}
      >
        <div className="min-w-0 space-y-6">
          {editionSection}
          {expansion && page ? (
            <GameExpansionPreview
              field={expansion}
              page={page}
              locale={locale}
              spoiler={spoiler}
              realm={realm}
              href={destinations?.relations}
            />
          ) : null}
          {about}
          {destinations?.requirements ? (
            <GameOverviewRequirements
              href={destinations.requirements}
              page={page}
              locale={locale}
              realm={realm}
              visitHref={visitHref}
              unavailable={busy || !!failure}
            />
          ) : null}
        </div>
        {community && page?.admitted ? (
          <aside
            aria-label={m.game_profile_classification({}, o)}
            className="min-w-0 space-y-3 border-t border-border pt-4"
          >
            <GameLeadFactRows
              page={page}
              locale={locale}
              spoiler={spoiler}
              link={Link}
              slot="game-capabilities"
              properties={['schema:gamePlatform', 'schema:numberOfPlayers', 'wdt:P408', 'schema:inLanguage']}
            />
            <nav aria-label={m.subject_details({}, o)} className="min-w-0 divide-y divide-border">
              {destinations?.details ? (
                <GameDestination href={destinations.details}>{m.subject_details({}, o)}</GameDestination>
              ) : null}
              {destinations?.credits ? (
                <GameDestination href={destinations.credits}>{m.subject_credits({}, o)}</GameDestination>
              ) : null}
              {destinations?.relations ? (
                <GameDestination href={destinations.relations}>{m.subject_relations({}, o)}</GameDestination>
              ) : null}
            </nav>
          </aside>
        ) : null}
      </div>
      {community}
      {readerHeading}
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
          {!compact && !lead ? (
            <div className="min-w-0 space-y-2">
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
                {page.unsupported.length ? (
                  <p role="status">
                    {m.game_reader_missing({ fields: page.unsupported.map((kind) => unsupported[kind]).join(', ') }, o)}
                  </p>
                ) : null}
                {!page.groups.length ? <p>{m.game_reader_empty({}, o)}</p> : null}
                {page.groups.map((group) => {
                  const fields = group.fields.filter((field) => field !== expansion);
                  if (!fields.length) return null;
                  const content = (
                    <section
                      key={`${group.id}:${window.revision}`}
                      className="min-w-0 space-y-3"
                      data-game-fact-group={group.id}
                    >
                      {(group.id === 'facts' && about) || group.id === 'credits' || group.id === 'relations' ? null : (
                        <h3 className="text-base font-semibold">{groups[group.id]}</h3>
                      )}
                      <FactRows>{fields.map(renderField)}</FactRows>
                    </section>
                  );
                  if (group.id !== 'credits' && group.id !== 'relations') return content;
                  const href = destinations?.[group.id];
                  return (
                    <div key={group.id} className="min-w-0 space-y-2">
                      {href ? (
                        <GameDestination href={href} target="_blank" rel="noopener" onClick={focus.navigate}>
                          {group.id === 'credits' ? m.subject_credits({}, o) : m.subject_relations({}, o)}
                        </GameDestination>
                      ) : null}
                      <details
                        data-game-extra-group={group.id}
                        open={
                          (returnState?.kind === 'current' &&
                            group.fields.some((field) =>
                              field.statements.some((statement) => statement.id === returnState.statement.id),
                            )) ||
                          undefined
                        }
                        className="min-w-0"
                      >
                        <NativeDisclosureSummary className="py-2 text-sm font-medium text-primary">
                          {groups[group.id]}
                        </NativeDisclosureSummary>
                        <div className="pt-2">{content}</div>
                      </details>
                    </div>
                  );
                })}
              </section>
            </>
          )}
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
          <details data-slot="game-reading-details" className="min-w-0 border-t border-border pt-3">
            <NativeDisclosureSummary className="py-2 text-sm font-medium text-primary">
              {m.literary_reader_about_reading({}, o)}
            </NativeDisclosureSummary>
            <p className="text-sm text-muted-foreground">{m.game_reader_scope({}, o)}</p>
            <p className="text-sm text-muted-foreground">{m.game_reader_return({}, o)}</p>
            <div className="min-w-0 space-y-2 pt-3" data-slot="game-window-address">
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
            </div>
          </details>
          <nav className="flex flex-wrap gap-3" aria-label={m.subject_editions({}, o)}>
            <button
              type="button"
              className={cn(buttonVariants({ variant: 'outline' }), action)}
              hidden={!window.previous}
              disabled={busy || !window.previous}
              onClick={request(window.back)}
            >
              {m.game_reader_previous({}, o)}
            </button>
            {failure?.reason !== 'restart' && (
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'outline' }), action)}
                disabled={busy}
                onClick={request(window.start)}
              >
                {window.requested.cursor ? m.game_reader_start({}, o) : m.game_reader_refresh({}, o)}
              </button>
            )}
          </nav>
          {sources.length > 0 && (
            <details className="min-w-0 space-y-2 border-t border-border pt-3 text-sm">
              <NativeDisclosureSummary className="py-2 font-medium text-primary">
                {m.subject_sources({}, o)}
              </NativeDisclosureSummary>
              <SourceRecordList sources={sources} empty={m.music_reader_source_unavailable({}, o)} />
            </details>
          )}
        </div>
      ) : null}
    </div>
  );
}
