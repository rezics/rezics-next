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
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { contextHref } from '../../pages/context-navigation';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import type { GameReaderAddress, GameReaderRead, GameReaderTransport } from './model';
import { WorkReadingProvider, useWorkReading, type WorkReadingPort } from '../work-reading-port';

import { action, linkClass } from './reading/controls';
import { useEditionWindow } from './reading/window';
import { GameExternalLinks } from './reading/external';
import { useReaderFocus } from './reading/focus';
import { RetiredReading, SafeNavigation } from './reading/recovery';
import { gameReaderReturnMessage, resolveGameReaderReturn } from './reading/return';
import { GameLeadMediaContext } from './reading/lead';
import { GameWorkFacts } from './reading/facts';
import { GameReleases } from './reading/releases';
import { GameExpansionPreview } from './reading/related';
import type { GameClassificationReturn } from '../game-current-visit-descriptor';
import {
  GameDestination,
  GameByline,
  GameCapabilities,
  GameLeadContext,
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
  panel?: (overview: ReactNode) => ReactNode;
  media?: ReactNode;
  about?: ReactNode;
  community?: ReactNode;
  visitHref?: string | undefined;
  destinations?: GameDestinations;
};

/** Source and authority replacement retire the entire window, its cursors, reveal consent and focus intent. */
export function GameDetail({ compact = false, ...props }: Props) {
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
  const detailHeading = (
    <h2
      id={id}
      ref={heading}
      data-game-detail-heading=""
      tabIndex={-1}
      className={props.lead ? 'sr-only focus:not-sr-only' : 'text-xl font-semibold'}
    >
      {m.game_reader_overview_title({}, o)}
    </h2>
  );
  const retired = (
    <div className="min-w-0 space-y-6">
      {props.returnSelection ? <p role="status">{m.game_visit_selection_unavailable({}, o)}</p> : null}
      <RetiredReading {...props} />
      {props.about}
      {props.community}
    </div>
  );
  return (
    <WorkReadingProvider port={port}>
      <section
        ref={section}
        data-slot="game-detail"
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
            detailHeading={detailHeading}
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
          <div className="min-w-0 space-y-6">
            {props.lead}
            {detailHeading}
            {props.panel ? props.panel(retired) : retired}
          </div>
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
  panel,
  media,
  about,
  community,
  visitHref,
  destinations,
  detailHeading,
  initial,
  current,
  focusHeading,
  focusAssertion,
  returnFocusActive,
  completeReturnFocus,
}: Props & {
  detailHeading: ReactNode;
  current: () => boolean;
  focusHeading: () => void;
  focusAssertion: (statement: string) => boolean;
  returnFocusActive: () => boolean;
  completeReturnFocus: () => void;
}) {
  const o = { locale: locale as never };
  const focus = useReaderFocus(current, focusHeading);
  const window = useEditionWindow({
    address: { id, context, type },
    initial,
    transport,
    current,
    replaced: focus.clearDestination,
  });
  const { page, failure, busy } = window;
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
  const header = lead ? (
    <GameLeadMediaContext value={page?.admitted ? media : null}>
      <GameLeadContext
        value={
          page?.admitted ? (
            <GameByline page={page} locale={locale} spoiler={spoiler} link={Link} destinations={destinations} />
          ) : null
        }
      >
        {lead}
      </GameLeadContext>
    </GameLeadMediaContext>
  ) : null;
  const embedded = !!(lead || community);
  const overview = (
    <div className="min-w-0 space-y-7" aria-busy={busy}>
      {busy && !page && <p role="status">{m.candidate_loading({}, o)}</p>}
      {missingReturnTarget ? (
        <p role="status">{m.game_visit_selection_changed({}, o)}</p>
      ) : returnState && returnState.kind !== 'current' && returnState.kind !== 'pending' ? (
        <p role="status">{gameReaderReturnMessage(returnState.kind, o)}</p>
      ) : null}
      {!page && !busy && <SafeNavigation id={id} locale={locale} realm={realm} />}
      {!page && failureNotice}
      {page && !compact && !lead ? (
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
      {page?.public.viewerActions?.state === 'unavailable' ? (
        <p role="status">{m.game_reader_advice_unavailable({}, o)}</p>
      ) : null}
      {page && !page.admitted ? <p role="status">{m.game_reader_unsupported({}, o)}</p> : null}
      {embedded && about && !page?.admitted && about}
      {page?.admitted && (
        <div
          className={cn(
            'grid min-w-0 items-start gap-7',
            embedded && 'lg:grid-cols-[minmax(0,1.85fr)_minmax(17rem,1fr)] lg:gap-10 xl:gap-14',
          )}
        >
          <div className="min-w-0 space-y-7">
            {about}
            <GameReleases
              page={page}
              locale={locale}
              realm={realm}
              spoiler={spoiler}
              window={window}
              preview={embedded}
              destinations={destinations}
              visitHref={visitHref}
              current={current}
              link={Link}
              navigate={focus.navigate}
              request={request}
              failureNotice={failureNotice}
            />
            {expansion && (
              <GameExpansionPreview
                field={expansion}
                page={page}
                locale={locale}
                spoiler={spoiler}
                realm={realm}
                href={destinations?.details}
              />
            )}
          </div>
          {embedded && (
            <aside aria-label={m.subject_details({}, o)} className="min-w-0 space-y-3">
              <h2 className="text-xl font-semibold">{m.subject_details({}, o)}</h2>
              <GameCapabilities page={page} locale={locale} spoiler={spoiler} link={Link} destinations={destinations} />
              <nav aria-label={m.subject_details({}, o)} className="min-w-0 divide-y divide-border/70">
                {destinations?.requirements && (
                  <GameDestination data-slot="game-overview-requirements" href={destinations.requirements}>
                    {m.subject_requirements({}, o)}
                  </GameDestination>
                )}
                {destinations?.credits && (
                  <GameDestination href={destinations.credits}>{m.subject_credits({}, o)}</GameDestination>
                )}
                {destinations?.relations && (
                  <GameDestination href={destinations.relations}>{m.subject_relations({}, o)}</GameDestination>
                )}
                {destinations?.details && (
                  <GameDestination href={destinations.details}>{m.game_reader_fallback({}, o)}</GameDestination>
                )}
              </nav>
            </aside>
          )}
        </div>
      )}
      {page && (
        <GameWorkFacts
          key={window.revision}
          page={page}
          locale={locale}
          spoiler={spoiler}
          current={current}
          link={Link}
          selection={returnState?.kind === 'current' ? returnState.statement.id : undefined}
          embedded={embedded}
        />
      )}
      {community}
    </div>
  );
  return (
    <div className="min-w-0 space-y-6">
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
          inLead={!!lead}
        >
          {header}
        </GameExternalLinks>
      ) : (
        header
      )}
      {detailHeading}
      {panel ? panel(overview) : overview}
    </div>
  );
}
