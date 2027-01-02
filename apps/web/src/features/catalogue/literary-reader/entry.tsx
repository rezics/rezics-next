import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useQueryClient } from '@tanstack/react-query';
import { PAGE_GLOBAL_CONTEXT, type PageContinuation, type SelectedContext } from '@rezics/composition';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import { usePanelAnchor } from '../../pages/overview-context';
import { browserObservation } from '../../../session';
import type { Subject, Related } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import { defaultReader } from '../../../subject/reader';
import { m } from '../../../paraglide/messages.js';
import { pageText, type PageLink } from '../../pages/shared';
import type { ProfileRelationWindow } from '../../pages/profile-relation-windows';
import { useOverview } from '../../pages/overview-section';
import { literaryAddress, literaryDestination } from './navigation';
import { appendLiteraryPrevious, literaryFocusId } from '../literary-visit/navigation';
import { useLiteraryVisitLocation } from '../literary-visit/location';
import {
  literaryGrain,
  literaryFocuses,
  literaryWindow,
  literaryWindowKind,
  literaryWindowState,
  literaryWindows,
  literaryWorkIdentity,
  type LiteraryDefinitions,
  type LiteraryWindow,
} from './model';
import { LiteraryReader } from './view';
import { LiteraryNativeWindow, LiteraryStatus } from './sections';
import { LiteraryFacts } from './facts';
import { LiteraryStreams } from './streams';
import { LiteraryOverviewDestinations } from './overview';
import { literaryFields, literaryView, literaryVisibleFamily } from './presentation';

/** The opening reading uses the ordinary native page's metadata, assertions and windows. */
export function LiteraryReaderEntry({
  work,
  related = {},
  source,
  locale,
  context,
  definitions,
  directions,
  descriptorState,
  digest,
  windows = [],
  reader = defaultReader,
  view = 'overview',
  realm,
  continuation,
  selectedNode,
  selectedStreamProperty,
  selectedStreamDirection,
  viewer = null,
  compactContents = false,
  directoryNodes,
  pageOwnsTitle = false,
}: {
  work: Subject;
  related?: Related;
  source: object;
  locale: string;
  context?: SelectedContext | null | undefined;
  definitions?: LiteraryDefinitions | undefined;
  directions?: ReleasedRelationDirectionResult[] | undefined;
  descriptorState?: 'released' | 'unsupported' | 'unavailable' | undefined;
  digest?: string | undefined;
  windows?: readonly ProfileRelationWindow[];
  reader?: Reader;
  view?: string;
  realm?: string | undefined;
  continuation?: PageContinuation | undefined;
  selectedNode?: string | undefined;
  selectedStreamProperty?: string | undefined;
  selectedStreamDirection?: 'forward' | 'inverse' | undefined;
  viewer?: string | null;
  compactContents?: boolean;
  directoryNodes?: readonly string[] | undefined;
  pageOwnsTitle?: boolean;
}) {
  const anchor = usePanelAnchor('literary-reader');
  const overview = useOverview('');
  const value = overview?.value;
  const client = useQueryClient();
  const store = browserObservation(client);
  const authority = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const seen = useRef(new WeakSet<object>());
  const identity = JSON.stringify([
    work.id,
    work.type,
    context,
    locale,
    digest,
    view,
    realm,
    continuation,
    selectedNode,
    selectedStreamProperty,
    selectedStreamDirection,
    viewer,
  ]);
  const preferences = `${reader.spoilerLevel}:${reader.suitability}`;
  const visit = useLiteraryVisitLocation();
  const contextMismatch = visit.hasContext && (visit.invalid || visit.context !== (context?.id ?? undefined));
  const currentPrevious = visit.invalid || contextMismatch ? [] : visit.previous;
  const requestedFocus = visit.invalid || contextMismatch ? undefined : visit.focus;
  const captured = useRef<{
    source: object;
    identity: string;
    authority: typeof authority;
    preferences: string | undefined;
    definitions: typeof definitions;
    retired: boolean;
    generation: number;
  } | null>(null);
  if (!captured.current || captured.current.source !== source) {
    captured.current = {
      source,
      identity,
      authority,
      preferences: reader === defaultReader ? undefined : preferences,
      definitions,
      retired: seen.current.has(source),
      generation: (captured.current?.generation ?? 0) + 1,
    };
    seen.current.add(source);
  } else {
    if (captured.current.authority.state === 'unknown' && authority.state !== 'unknown' && !captured.current.retired)
      captured.current.authority = authority;
    // The ordinary page supplies the shared sentinel until actual preferences arrive, even at default values.
    if (captured.current.preferences === undefined && reader !== defaultReader && !captured.current.retired)
      captured.current.preferences = preferences;
    if (
      captured.current.identity !== identity ||
      captured.current.authority !== authority ||
      (captured.current.preferences !== undefined && captured.current.preferences !== preferences) ||
      captured.current.definitions !== definitions
    )
      captured.current.retired = true;
  }
  const retired = captured.current.retired;
  const supplied = useMemo(() => (definitions ? literaryWindows(windows, definitions) : []), [windows, definitions]);
  const requestedNode = selectedNode ?? continuation?.node;
  const expectsStream = selectedStreamProperty !== undefined || selectedStreamDirection !== undefined;
  const requestedStream = requestedNode
    ? supplied.find(
        (native) =>
          native.node === requestedNode &&
          (!expectsStream ||
            (native.property === selectedStreamProperty && native.direction === selectedStreamDirection)),
      )
    : undefined;
  const selectionLost =
    (expectsStream && !requestedStream) ||
    (requestedNode !== undefined && !requestedStream) ||
    (selectedNode !== undefined && continuation !== undefined && selectedNode !== continuation.node);
  const focusedRetiredStream =
    typeof document !== 'undefined' &&
    selectionLost &&
    document.activeElement instanceof Element &&
    !!document.activeElement.closest('[data-slot="literary-reader"]') &&
    !!document.activeElement.closest('[data-stream-node], [data-slot="literary-window"]');
  useEffect(() => {
    if (focusedRetiredStream) document.getElementById(anchor + '-title')?.focus();
  }, [anchor, source, focusedRetiredStream]);
  const readingRetired = retired || contextMismatch;
  const activeFor = (kind: 'members' | 'editions') => {
    if (selectionLost) return undefined;
    if (requestedStream && definitions && literaryWindowKind(requestedStream, definitions) === kind)
      return requestedStream;
    return supplied.find((native) => definitions && literaryWindowKind(native, definitions) === kind);
  };
  const activeMembers = activeFor('members');
  const activeEditions = activeFor('editions');
  const presentationView = literaryView(view);
  const visibleFamily = literaryVisibleFamily(presentationView);
  const grain = literaryGrain(work.type, definitions);
  const active =
    visibleFamily === 'members' ? activeMembers : visibleFamily === 'editions' ? activeEditions : undefined;
  // Share this one projection with rendering and focus admission; choices retain only their native window.
  const activeWindow = useMemo(() => {
    if (!active || readingRetired || !grain || descriptorState !== 'released') return undefined;
    const direction = directions?.find(
      (admitted) => admitted.property === active.property && admitted.direction === active.direction,
    );
    return direction?.state === 'admitted' && direction.release === digest
      ? literaryWindow(active, work.id, locale, reader)
      : {
          native: active,
          rows: [],
          withheld: false,
          state: direction?.state === 'unsupported' ? ('unsupported' as const) : ('unavailable' as const),
        };
  }, [
    active,
    readingRetired,
    grain,
    descriptorState,
    directions,
    digest,
    work.id,
    locale,
    reader.spoilerLevel,
    reader.suitability,
  ]);
  const windowState = (native: ProfileRelationWindow) => {
    if (activeWindow?.native === native) return activeWindow.state;
    const direction = directions?.find(
      (admitted) => admitted.property === native.property && admitted.direction === native.direction,
    );
    if (direction?.state !== 'admitted' || direction.release !== digest)
      return direction?.state === 'unsupported' ? ('unsupported' as const) : ('unavailable' as const);
    return literaryWindowState(native, work.id, locale, reader);
  };
  const admittedFocus = new Set(
    !readingRetired && definitions && grain && descriptorState === 'released'
      ? literaryFocuses(
          work,
          definitions,
          directions,
          digest,
          reader,
          compactContents ? [] : literaryFields(presentationView),
          activeWindow,
        ).map(literaryFocusId)
      : [],
  );
  const currentFocus =
    requestedFocus && admittedFocus.has(literaryFocusId(requestedFocus)) ? requestedFocus : undefined;
  const focusedAssertion =
    typeof document !== 'undefined' && document.activeElement instanceof Element
      ? document.activeElement.closest('[id^="literary-row-"]')
      : null;
  const focusedDisclosureLost =
    !!focusedAssertion?.closest('[data-slot="literary-reader"]') && !admittedFocus.has(focusedAssertion.id);
  useEffect(() => {
    if (focusedDisclosureLost) document.getElementById(anchor + '-title')?.focus();
  }, [anchor, focusedDisclosureLost, source]);
  const routeFor = (native: ProfileRelationWindow) => {
    const kind = definitions ? literaryWindowKind(native, definitions) : undefined;
    return view === 'overview' ? 'overview' : kind === 'editions' ? 'editions' : 'contents';
  };
  const addressFor = (
    native: ProfileRelationWindow,
    addressView: string,
    keepCursor: boolean,
    focus?: string,
    previous = currentPrevious,
  ) =>
    literaryAddress({
      id: work.id,
      label: pageText(work.labels, locale).text,
      locale,
      view: addressView,
      realm,
      context,
      stream: { node: native.node, property: native.property, direction: native.direction },
      ...(keepCursor && view !== 'overview' && addressView === view && continuation?.node === native.node
        ? { continuation }
        : {}),
      focus,
      previous,
    });
  const returnAddressFor = (
    focus: string,
    addressView = view,
    addressContinuation = continuation,
    native: ProfileRelationWindow | undefined = requestedStream,
  ) =>
    literaryAddress({
      id: work.id,
      label: pageText(work.labels, locale).text,
      locale,
      view: addressView,
      realm,
      context,
      ...(native
        ? { stream: { node: native.node, property: native.property, direction: native.direction } }
        : addressView === 'overview'
          ? {}
          : { node: addressContinuation?.node }),
      ...(addressView !== 'overview' && addressContinuation ? { continuation: addressContinuation } : {}),
      focus,
      previous: currentPrevious,
    });
  const returnTo =
    requestedStream && !selectionLost
      ? addressFor(requestedStream, view, true, currentFocus)
      : literaryAddress({
          id: work.id,
          label: pageText(work.labels, locale).text,
          locale,
          view,
          realm,
          context,
          ...(view !== 'overview' && continuation ? { continuation } : {}),
          focus: currentFocus,
          previous: currentPrevious,
        });
  const freshAddress = literaryAddress({ id: work.id, label: '', locale, view: 'overview', realm, context });
  const recoveryHref = selectionLost ? freshAddress : contextMismatch ? freshAddress : returnTo;
  const o = { locale: locale as never };
  const type = pageText(definitions?.types[work.type]?.labels, locale);
  const matching = value?.subject === work.id && (value.context?.id ?? null) === (context?.id ?? null);
  const factsHref = literaryAddress({ id: work.id, label: '', locale, view: 'details', realm, context }).replace(
    /#literary-reader$/,
    '',
  );
  const editionHref =
    matching && value?.sections.has('editions')
      ? literaryAddress({ id: work.id, label: '', locale, view: 'editions', realm, context }).replace(
          /#literary-reader$/,
          '',
        )
      : undefined;
  const sourcesHref = literaryAddress({ id: work.id, label: '', locale, view: 'sources', realm, context }).replace(
    /#literary-reader$/,
    '',
  );
  const linkFor =
    (returnAddress: string): PageLink =>
    ({ href, ...props }) => {
      const destination = new URL(href, 'https://rezics.invalid');
      const match = /^\/[^/]+\/subjects\/([^/]+)\/([^/]+)/.exec(destination.pathname);
      return match ? (
        <a
          {...props}
          href={literaryDestination(match[1]!, decodeURIComponent(match[2]!), locale, returnAddress, realm, context)}
        />
      ) : (
        <a {...props} href={href} />
      );
    };
  const [focusMissing, setFocusMissing] = useState(false);
  const workIdentity = literaryWorkIdentity(work, locale);
  useEffect(() => {
    if (!requestedFocus || readingRetired || typeof document === 'undefined') {
      setFocusMissing(false);
      return;
    }
    const target = currentFocus ? document.getElementById(literaryFocusId(currentFocus)) : null;
    if (target && document.activeElement === document.body) {
      target.focus();
      // A title at the bottom edge can leave the edition choice behind the phone navigation.
      if (view === 'editions') target.closest('li[data-statement-id]')?.scrollIntoView?.({ block: 'nearest' });
      setFocusMissing(false);
    } else {
      setFocusMissing(!target);
    }
  }, [requestedFocus, currentFocus, readingRetired, source, supplied, view]);
  return (
    <LiteraryReader
      key={captured.current.generation}
      anchor={anchor}
      identity={workIdentity}
      locale={locale}
      view={presentationView}
      composed={matching === true}
      pageOwnsTitle={pageOwnsTitle}
      compactContents={compactContents}
      editionHref={editionHref ?? undefined}
      factsHref={factsHref ?? undefined}
      retired={readingRetired}
      recoveryHref={recoveryHref}
      sourcesHref={sourcesHref}
      shelfType={descriptorState === 'released' && grain ? work.type : undefined}
      scopeText={m.literary_grain_scope({}, o)}
      grainLabel={
        type.text ? (
          <p lang={type.lang} data-type={work.type} className="text-sm text-muted-foreground">
            {type.text}
          </p>
        ) : null
      }
    >
      {!definitions || !grain || descriptorState !== 'released' ? (
        <LiteraryStatus state={descriptorState === 'unsupported' ? 'unsupported' : 'unavailable'} locale={locale} />
      ) : (
        <>
          {presentationView === 'overview' && (
            <LiteraryOverviewDestinations
              subject={work.id}
              label={workIdentity.title.text}
              locale={locale}
              context={context}
              realm={realm}
              series={grain === 'series'}
              views={[
                ...(activeMembers ? [{ view: 'contents' } as const] : []),
                ...(activeEditions || editionHref ? [{ view: 'editions' } as const] : []),
                ...(work.statements['rezics:crossMediaCounterpart']?.length ? [{ view: 'relations' } as const] : []),
              ]}
            />
          )}
          {focusMissing && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.literary_visit_currentness({}, o)}
            </p>
          )}
          {selectionLost ? (
            <div role="status" data-state="unavailable" className="space-y-2 text-sm text-muted-foreground">
              <p>{m.literary_grain_stream_missing({}, o)}</p>
              <a
                href={freshAddress}
                className={cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start text-start', 'underline')}
              >
                {m.literary_grain_stream_recover({}, o)}
              </a>
            </div>
          ) : (
            <div className="space-y-6">
              {(visibleFamily ? [visibleFamily] : []).map((kind) => {
                const candidates = supplied.filter(
                  (native) => definitions && literaryWindowKind(native, definitions) === kind,
                );
                const heading = kind === 'members' ? m.literary_grain_members({}, o) : m.literary_grain_editions({}, o);
                const streamView = kind === 'editions' ? 'editions' : 'contents';
                const renderNative = (projected: LiteraryWindow) => {
                  const native = projected.native;
                  const state = projected.state;
                  const stream = { node: native.node, property: native.property, direction: native.direction };
                  const current =
                    view === streamView &&
                    active?.node === native.node &&
                    active.property === native.property &&
                    active.direction === native.direction;
                  const currentPage: import('../literary-visit/navigation').LiteraryPreviousAddress = {
                    view: streamView,
                    node: native.node,
                    streamProperty: native.property,
                    streamDirection: native.direction,
                    ...(continuation?.node === native.node ? { cursor: continuation.cursor } : {}),
                    ...(currentFocus ? { focus: currentFocus } : {}),
                  };
                  // A deep link or a truncated return trail has no reliable numeric position.
                  const knownStart =
                    currentPrevious.length > 0 &&
                    !currentPrevious[0]!.cursor &&
                    currentPrevious.every(
                      (item) =>
                        item.view === streamView &&
                        item.node === native.node &&
                        item.streamProperty === native.property &&
                        item.streamDirection === native.direction,
                    );
                  const pageNumber = !currentPage.cursor ? 1 : knownStart ? currentPrevious.length + 1 : undefined;
                  const nextHistory = appendLiteraryPrevious(currentPrevious, currentPage);
                  const rowContinuation = continuation?.node === native.node ? continuation : undefined;
                  const rowReturnTo = (focus: string, cursor?: string) =>
                    returnAddressFor(
                      focus,
                      streamView,
                      cursor ? { node: native.node, cursor } : rowContinuation,
                      native,
                    );
                  // An earlier address includes the exact stream, focus and only its own history prefix.
                  const prior =
                    current && currentPage.cursor
                      ? currentPrevious.map((previous, index) =>
                          literaryAddress({
                            id: work.id,
                            label: '',
                            locale,
                            view: previous.view,
                            realm,
                            context,
                            ...(previous.streamProperty && previous.streamDirection && previous.node
                              ? {
                                  stream: {
                                    node: previous.node,
                                    property: previous.streamProperty,
                                    direction: previous.streamDirection,
                                  },
                                }
                              : previous.node
                                ? { node: previous.node }
                                : {}),
                            ...(previous.node && previous.cursor
                              ? { continuation: { node: previous.node, cursor: previous.cursor } }
                              : {}),
                            focus: previous.focus,
                            previous: currentPrevious.slice(0, index),
                          }),
                        )
                      : [];
                  const returnHref = addressFor(native, routeFor(native), current, current ? currentFocus : undefined);
                  const nextHref =
                    native.next &&
                    native.next !== currentPage.cursor &&
                    !currentPrevious.some((item) => item.node === native.node && item.cursor === native.next)
                      ? literaryAddress({
                          id: work.id,
                          label: '',
                          locale,
                          view: streamView,
                          realm,
                          context,
                          stream,
                          continuation: { node: native.node, cursor: native.next },
                          previous: nextHistory,
                        })
                      : undefined;
                  const editionDigest =
                    current &&
                    grain === 'work' &&
                    view === 'editions' &&
                    native.property === 'schema:exampleOfWork' &&
                    native.direction === 'inverse' &&
                    native.status === 200 &&
                    // A readable continuation can have no disclosed rows. Keep the visit alive
                    // through that window without admitting denied or invalid responses.
                    (state === 'ready' ||
                      state === 'sparse' ||
                      (!!rowContinuation && (state === 'empty' || state === 'withheld')))
                      ? digest
                      : undefined;
                  return (
                    <LiteraryNativeWindow
                      key={`${native.node}:${native.property}:${native.direction}`}
                      editionVisit={editionDigest ? { digest: editionDigest, viewer } : undefined}
                      searchEditions={
                        !!editionDigest &&
                        !visit.invalid &&
                        realm === undefined &&
                        value?.realm === undefined &&
                        work.context === PAGE_GLOBAL_CONTEXT &&
                        (!context || (context.population.kind === 'global' && context.id === PAGE_GLOBAL_CONTEXT)) &&
                        definitions.types['bf:Instance']?.facets?.includes(native.property) === true
                      }
                      window={projected}
                      rootId={work.id}
                      reader={reader}
                      currentFocus={currentFocus}
                      definitions={definitions}
                      locale={locale}
                      returnToFor={rowReturnTo}
                      realm={realm}
                      context={context}
                      rootLabel={workIdentity.title.text}
                      rootTitles={workIdentity.titles.map((title) => title.text)}
                      nextHref={nextHref}
                      pageNumber={pageNumber}
                      retryHref={state === 'unavailable' ? returnHref : undefined}
                      restartHref={literaryAddress({
                        id: work.id,
                        label: '',
                        locale,
                        view: streamView,
                        realm,
                        context,
                        stream,
                      })}
                      prior={prior}
                      currentHref={currentPage.cursor ? returnHref : undefined}
                      showVolumeGaps={grain === 'series'}
                      compact={compactContents}
                    />
                  );
                };
                return (
                  <LiteraryStreams
                    key={kind}
                    candidates={candidates}
                    directoryOwnsChoices={candidates.every(({ node }) => directoryNodes?.includes(node))}
                    active={active}
                    definitions={definitions}
                    locale={locale}
                    heading={heading}
                    compact={compactContents}
                    stateFor={windowState}
                    hrefFor={(native, current) =>
                      addressFor(native, routeFor(native), current, current ? currentFocus : undefined)
                    }
                  >
                    {activeWindow ? renderNative(activeWindow) : null}
                  </LiteraryStreams>
                );
              })}
            </div>
          )}
          {!compactContents && (
            <LiteraryFacts
              work={work}
              related={related}
              definitions={definitions}
              directions={directions}
              digest={digest}
              reader={reader}
              locale={locale}
              view={presentationView}
              returnToFor={returnAddressFor}
              linkFor={linkFor}
              currentFocus={currentFocus}
              secondary={presentationView !== 'overview'}
            />
          )}
        </>
      )}
    </LiteraryReader>
  );
}
