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
import { gameOrigin, gameReturnAt, gameVisit } from './reading/navigation';
import type { GameDefinitions } from './contents';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import type { GameReaderAddress, GameReaderRead, GameReaderTransport } from './model';
import { WorkReadingProvider, useWorkReading, type WorkReadingPort } from '../work-reading-port';

import { action, linkClass } from './reading/controls';
import { useEditionWindow } from './reading/window';
import { GameExternalLinks } from './reading/external';
import { useReaderFocus } from './reading/focus';
import { RetiredReading, SafeNavigation } from './reading/recovery';
import { gameReaderReturnMessage, resolveGameReaderReturn } from './reading/return';
import { GameLeadMediaContext, gameColumns } from './reading/lead';
import { GameWorkFacts } from './reading/facts';
import { useNativeReleaseVisit } from '../native-release-visit';
import { GameReleases } from './reading/releases';
import { GameContent } from './reading/contents';
import type { GameClassificationReturn } from '../game-current-visit-descriptor';
import { GameLeadContext, GameSidebar, type GameDestinations } from './reading/presentation';

type Props = GameReaderAddress & {
  locale: string;
  /** Embedded identity is supplied by the ordinary Subject frame; fact hierarchy is always compact. */
  compact?: boolean;
  realm?: string | undefined;
  source: object | string;
  reader: string | null;
  readerPreferencesPending?: boolean;
  spoiler?: number | undefined;
  returnSelection?: GameClassificationReturn | undefined;
  transport: GameReaderTransport;
  initial?: GameReaderRead;
  refresh?: () => Promise<void>;
  reading?: WorkReadingPort;
  /** The page's existing header and About/Summary mounts. */
  lead?: ReactNode;
  panel?: (overview: ReactNode, tools?: ReactNode) => ReactNode;
  media?: ReactNode;
  about?: ReactNode;
  community?: ReactNode;
  visitHref?: string | undefined;
  release?: GameDefinitions | undefined;
  destinations?: GameDestinations;
};

/** Source and authority replacement retire the entire window, its cursors, reveal consent and focus intent. */
export function GameWork({ compact = false, ...props }: Props) {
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
  // The first reader projection can replace the anonymous source. Only the prepared window
  // should request a saved address. Its own admission still decides which rows are visible.
  const releaseVisit = useNativeReleaseVisit(
    props.readerPreferencesPending
      ? undefined
      : JSON.stringify([
          'game',
          props.id,
          props.context,
          props.type,
          props.locale,
          props.realm,
          props.reader,
          props.spoiler ?? 0,
          props.initial?.ok ? props.initial.digest : undefined,
        ]),
    reading.key,
  );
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
      data-game-work-heading=""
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
      {props.community}
    </div>
  );
  return (
    <WorkReadingProvider port={port}>
      <section
        ref={section}
        data-slot="game-work"
        aria-labelledby={id}
        className="min-w-0 space-y-4 [overflow-wrap:anywhere]"
        onFocusCapture={(event) => {
          focused.current = keyboard.current ? event.target : null;
        }}
      >
        {reading.available ? (
          <GameWindow
            key={reading.key + (releaseVisit.arrival ? '-return' : '')}
            {...props}
            releaseVisit={releaseVisit}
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
  releaseVisit,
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
  release,
  destinations,
  detailHeading,
  initial,
  current,
  focusHeading,
  focusAssertion,
  returnFocusActive,
  completeReturnFocus,
}: Props & {
  releaseVisit: ReturnType<typeof useNativeReleaseVisit>;
  detailHeading: ReactNode;
  current: () => boolean;
  focusHeading: () => void;
  focusAssertion: (statement: string) => boolean;
  returnFocusActive: () => boolean;
  completeReturnFocus: () => void;
}) {
  const o = { locale: locale as never };
  const focus = useReaderFocus(current, focusHeading);
  const returning = gameReturnAt(visitHref);
  const window = useEditionWindow({
    returnHistory: releaseVisit.arrival?.history,
    returnCursor: releaseVisit.arrival
      ? releaseVisit.arrival.cursor
      : returning?.group === 'release'
        ? returning.cursor
        : undefined,
    address: { id, context, type },
    initial,
    transport,
    current,
    replaced: focus.clearDestination,
  });
  const { page, failure, busy } = window;
  const arriving = useRef(true);
  const request =
    (operation: () => Promise<boolean>) => (event: Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>) => {
      arriving.current = false;
      void focus.request(event, operation);
    };
  const label = page ? pickText(page.public.subject.labels, locale) : undefined;
  const origin = gameOrigin({ id, label: label?.text ?? '', context }, locale, realm, visitHref);
  const Link = (props: ComponentProps<'a'>) => (
    <a
      {...props}
      href={gameVisit(props.href ?? '', origin, locale, realm)}
      className={props.className ?? linkClass}
      {...(/^https?:/.test(props.href ?? '')
        ? { target: '_blank', rel: 'noopener noreferrer', onClick: focus.navigate }
        : {
            onClick: (event: MouseEvent<HTMLAnchorElement>) => {
              if (!current()) event.preventDefault();
              else props.onClick?.(event);
            },
          })}
    />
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
  const bound =
    page?.admitted &&
    !page.public.account &&
    page.public.subject.id === id &&
    page.public.subject.context === context &&
    page.public.subject.type === type;
  const header = lead ? (
    <GameLeadMediaContext value={bound ? media : null}>
      <GameLeadContext value={bound ? { page, locale, spoiler, link: Link, destinations } : null}>
        {lead}
      </GameLeadContext>
    </GameLeadMediaContext>
  ) : null;
  const embedded = !!(lead || community);
  const inspection = page?.admitted && (
    <GameReleases
      page={page}
      visit={arriving.current ? releaseVisit : { ...releaseVisit, arrival: undefined }}
      locale={locale}
      realm={realm}
      spoiler={spoiler}
      window={window}
      destinations={destinations}
      visitHref={visitHref}
      current={current}
      link={Link}
      navigate={(event) => {
        if (!current()) event.preventDefault();
      }}
      request={request}
      failureNotice={failureNotice}
    />
  );
  const selection = returnState?.kind === 'current' ? returnState.statement.id : undefined;
  const facts = page && (
    <GameWorkFacts
      key={window.revision}
      page={page}
      locale={locale}
      spoiler={spoiler}
      current={current}
      link={Link}
      selection={selection}
      embedded={embedded}
    />
  );
  const tools = panel && (
    <>
      {inspection}
      {!selection && facts}
    </>
  );
  const overview = (
    <div className="@container/game min-w-0 space-y-7" aria-busy={busy}>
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
      {bound && embedded && (
        <div className={cn(gameColumns, '@2xl/game:has-[>div:not(:empty)]:grid-cols-[minmax(0,1fr)_var(--game-rail)]')}>
          <div className="min-w-0 space-y-8 empty:hidden">
            {(window.filling || (!busy && !failure)) && (
              <GameContent
                page={page}
                locale={locale}
                realm={realm}
                spoiler={spoiler}
                release={release}
                visitHref={visitHref}
                preview
                href={destinations?.contents}
              />
            )}
            {!destinations?.contents && (
              <GameExternalLinks
                subject={page.public.subject}
                fields={page.destinationFields ?? []}
                locale={locale}
                current={current}
                contents={{ spoiler, related: page.public.related }}
              />
            )}
            {about}
          </div>
          <GameSidebar page={page} locale={locale} spoiler={spoiler} link={Link} destinations={destinations} />
        </div>
      )}
      {!panel && inspection}
      {(!panel || selection) && facts}
      {community}
    </div>
  );
  return (
    <div className="min-w-0 space-y-6">
      {header}
      {!embedded && bound && !!page.destinationFields?.length && (
        <GameExternalLinks
          subject={page.public.subject}
          fields={page.destinationFields ?? []}
          locale={locale}
          current={current}
        />
      )}
      {detailHeading}
      {panel ? panel(overview, tools) : overview}
    </div>
  );
}
