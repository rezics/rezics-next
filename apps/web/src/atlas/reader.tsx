import {
  atlasTarget,
  type AtlasDetail,
  type AtlasEvent,
  type AtlasReference,
  type AtlasSheet,
  type AtlasWindow,
} from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ArrowRight, ArrowUpRight, EyeOff, MapPin, Share2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PreviewImages } from '../editor/preview-images';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import { MapExplorer, MapFrame } from '../threads/subject-boards/map-reader';
import type { MapView } from '../threads/subject-boards/map-reading';
import { Preview } from '../threads/subject-boards/preview';
import { PreviewScope, usePreviews } from '../threads/subject-boards/preview-scope';
import { atlasCopyHref } from './address';
import { atlasHref, useAtlasSession } from './api';
import { useAtlasDisclosure } from './disclosure';
import { matchesRelease } from './embed-model';
import { useAtlasRelease } from './release';
import { versionLabel } from './gallery-parts';
import { useExploration } from './progress';
import {
  ascend,
  atlasIndex,
  eventVisit,
  firstVisit,
  follow,
  passageClues,
  sharedDate,
  sharedPlace,
  sheetMap,
  viewReference,
  visitSheet,
  type Visit,
  type ReadingContext,
} from './reader-model';
import {
  action,
  AtlasCalendar,
  EventLink,
  RevealButton,
  SheetNavigation,
  sheetName,
  type Navigation,
} from './reader-navigation';
import { sourceHref, useAtlasSource } from './sources';

export type PreviewScene = {
  visit: Visit;
  index: ReturnType<typeof atlasIndex>;
  context: ReadingContext;
  address: AtlasReference;
  source: ReturnType<typeof useAtlasSource>;
};

type ReaderProps = {
  header?: (ref: AtlasReference, hasDrawing: boolean) => React.ReactNode;
  atlas: AtlasDetail;
  view?: AtlasReference | undefined;
  embedded?: boolean | undefined;
  preview?:
    | boolean
    | { withoutPosts: ReadonlySet<string>; review: (scene: PreviewScene) => React.ReactNode }
    | undefined;
};

export function AtlasReader(props: ReaderProps) {
  const { identity } = useAtlasSession();
  const { atlas, view, preview } = props;
  // An editor may change the source and its layer meanings without changing the draft revision.
  const key = JSON.stringify([identity, atlas.id, atlas.revision, view, preview && atlas.definition]);
  return <ReadAtlas key={key} {...props} />;
}

function ReadAtlas({ atlas, view, embedded, preview, header }: ReaderProps) {
  const { definition } = atlas;
  const [trail, setTrail] = useState(() => [firstVisit(definition, view)]);
  const visit = trail.at(-1)!;
  const [revealed, setRevealed] = useState<ReadonlySet<AtlasWindow>>(() => new Set());
  const { chapter, choices, inPassage } = useAtlasDisclosure(definition);
  const context = useMemo(() => ({ chapter, choices, revealed }), [chapter, choices, revealed]);
  const progress = useExploration(preview ? null : atlas.id);
  const { at, branch } = visit;
  const openingDate = embedded ? undefined : sharedDate(definition, view);
  const [through, setThrough] = useState(openingDate);
  const index = useMemo(
    () => atlasIndex(definition, { at, branch }, context, through),
    [definition, at, branch, context, through],
  );
  const sheet = index.available.find((item) => item.key === visit.sheet);
  const gate = index.gates.get(visit.sheet);
  const active = sheet && !gate ? sheet : null;
  const studio = typeof preview === 'object' ? preview : undefined;
  const withheld = active && studio?.withoutPosts.has(active.source.postId);
  const source = useAtlasSource(withheld ? null : (active?.source ?? null));
  const event = index.events.find((item) => item.key === visit.event);
  const destination = useRef<HTMLDivElement>(null);
  const moving = useRef<{ target: 'sheet' | 'portal' | 'event'; event?: string; waiting?: boolean } | null>(null);
  useLayoutEffect(() => {
    const root = destination.current;
    const move = moving.current;
    if (!root || !move) return;
    const document = root.ownerDocument;
    moving.current = null;
    if (move.waiting && document.activeElement !== root) return;
    const link =
      move.target === 'event'
        ? Array.from(root.querySelectorAll<HTMLElement>('[data-place-event]')).find(
            (item) => item.dataset.placeEvent === move.event,
          )
        : move.target === 'portal' && root.querySelector<HTMLElement>('[data-atlas-portal]');
    if (link) {
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!move.waiting) {
      root.focus({ preventScroll: true });
      root.scrollIntoView({ block: 'start' });
    }
    if (move.target === 'sheet' || !active || (source.status !== 'loading' && source.status !== 'idle')) return;
    // Wait for a fresh source read on Back. Do not take focus after a newer gesture.
    moving.current = { ...move, waiting: true };
    const controller = new AbortController();
    const cancel = () => {
      moving.current = null;
    };
    for (const event of ['keydown', 'pointerdown', 'focusin', 'wheel'])
      document.addEventListener(event, cancel, { capture: true, signal: controller.signal });
    return () => controller.abort();
  }, [trail, source.status]);

  function navigate(next: Visit[]) {
    const previous = trail[next.length];
    const via = previous?.enteredVia;
    moving.current = previous?.fromPlaceEvent
      ? { target: 'event', event: previous.fromPlaceEvent }
      : { target: via && via === next.at(-1)?.selection ? 'portal' : 'sheet' };
    setTrail(next);
  }
  const replace = (next: Visit) => setTrail([...trail.slice(0, -1), next]);
  const reveal = (item: AtlasWindow) => setRevealed(new Set(revealed).add(item));
  const openSheet = (key: string, enteredVia?: string) =>
    navigate(follow(trail, { ...visitSheet(visit, key), enteredVia }));
  const openEvent = (event: AtlasEvent, origin?: 'place') => {
    const next = eventVisit(visit, event);
    if (origin === 'place') next.fromPlaceEvent = event.key;
    navigate(follow(trail, next));
  };
  const awayFromOpening =
    through !== openingDate ||
    trail.length > 1 ||
    revealed.size > 0 ||
    visit.layers !== null ||
    at !== openingDate ||
    branch !== (view?.branch ?? definition.branches[0]) ||
    visit.selection !== (view?.marker ?? null);
  function restoreShared() {
    // Reset the map viewport and timeline search even when the reader only adjusted the date in place.
    moving.current = { target: 'sheet' };
    setTrail([{ ...firstVisit(definition, view), step: visit.step + 1 }]);
    setRevealed(new Set());
    setThrough(openingDate);
  }
  function limitTimeline() {
    setThrough(at);
    // A Back or ancestor jump cannot reopen a later drawing behind the new limit.
    setTrail(trail.filter((item) => item.at <= at));
  }
  function returnToStart() {
    // An unavailable sheet must not take a dated visit past its opening date.
    const start = through !== undefined && through < definition.initial ? { id: atlas.id, at: through } : undefined;
    navigate(follow(trail, firstVisit(definition, start)));
  }
  function changeMap(next: MapView) {
    replace({ ...visit, ...next, event: next.selection === visit.selection ? visit.event : undefined });
  }
  const navigation = { index, visit, openSheet, openEvent, reveal };
  const title = embedded ? atlas.title : active ? sheetName(active) : m.subject_map_title();

  const drawing = active && source.data ? sheetMap(active, source.data.map, visit, context) : null;
  const sourceError =
    source.status === 'error' || source.status === 'unavailable' ? (
      <div className="flex flex-wrap items-center gap-2">
        <span role="status">
          {source.status === 'unavailable' ? m.atlas_reader_unavailable() : m.atlas_reader_failed()}
        </span>
        <Button type="button" size="sm" variant="outline" className={action} onClick={source.retry}>
          {m.document_image_retry()}
        </Button>
      </div>
    ) : null;
  function passageSummary() {
    if (!drawing) return sourceError;
    const clues = passageClues(drawing, choices);
    if (!clues.length) return null;
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {clues.map((marker) => (
          <span key={marker.key} className="flex min-w-0 items-start gap-1.5">
            <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <bdi className="min-w-0 wrap-anywhere">{marker.label}</bdi>
          </span>
        ))}
      </div>
    );
  }
  const ref = drawing
    ? viewReference(atlas.id, atlas.revision, visit, drawing.map)
    : {
        id: atlas.id,
        revision: atlas.revision,
        ...(active ? { sheet: active.key, at, ...(branch ? { branch } : {}) } : {}),
      };
  const sheets = (
    <SheetNavigation
      {...navigation}
      back={trail.length > 1 ? () => navigate(trail.slice(0, -1)) : undefined}
      parent={(key) => navigate(ascend(trail, key))}
    />
  );
  return (
    <>
      {header?.(ref, !!drawing)}
      {studio?.review({ visit, index, context, address: ref, source })}
      <PreviewScope identity={source.data}>
        <MapFrame
          title={title}
          toolbar={!embedded && (index.sheets.size > 1 || trail.length > 1) ? sheets : null}
          summary={inPassage ? passageSummary : undefined}
        >
          {(expanded) => (
            <div className="min-w-0 space-y-2 text-sm leading-snug wrap-anywhere">
              <div
                ref={destination}
                tabIndex={-1}
                role="group"
                aria-label={active ? sheetName(active) : m.subject_map_title()}
                className="min-w-0 scroll-mt-64 space-y-2 rounded-lg outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {expanded || embedded ? sheets : null}
                <AtlasCalendar
                  key={visit.step}
                  {...navigation}
                  definition={definition}
                  showFull={() => setThrough(undefined)}
                  limitTimeline={limitTimeline}
                  restoreShared={openingDate !== undefined && awayFromOpening ? restoreShared : undefined}
                  setTime={(at, branch) => replace({ ...visit, at, branch, selection: null, event: undefined })}
                />
                {revealed.size ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={action}
                    onClick={() => setRevealed(new Set())}
                  >
                    <EyeOff aria-hidden />
                    {m.atlas_reader_hide()}
                  </Button>
                ) : null}
                {active && event && !event.marker ? <EventDetails event={event} linked={!preview} /> : null}
                {!sheet ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span role="status">{m.atlas_reader_outside()}</span>
                    <Button type="button" variant="outline" size="sm" className={action} onClick={returnToStart}>
                      {m.atlas_reader_start()}
                    </Button>
                  </div>
                ) : gate ? (
                  <RevealButton item={gate} label={m.atlas_reader_reveal_sheet()} reveal={reveal} />
                ) : withheld ? (
                  <p role="status">{m.atlas_reader_unavailable()}</p>
                ) : source.data && active && drawing ? (
                  <Drawing
                    {...navigation}
                    atlas={atlas}
                    sheet={active}
                    source={source.data}
                    event={event}
                    drawing={drawing}
                    address={ref}
                    changeMap={changeMap}
                    expanded={expanded}
                    embedded={!!embedded}
                    progress={preview ? null : progress}
                  />
                ) : source.status === 'loading' || source.status === 'idle' ? (
                  <div role="status">
                    <span className="sr-only">{m.candidate_loading()}</span>
                    <Skeleton className="h-[clamp(14rem,42dvh,28rem)] w-full rounded-xl" />
                  </div>
                ) : (
                  sourceError
                )}
              </div>
              {!preview ? progress.controls : null}
            </div>
          )}
        </MapFrame>
      </PreviewScope>
    </>
  );
}

type DrawingProps = Navigation & {
  atlas: AtlasDetail;
  sheet: AtlasSheet;
  event: AtlasEvent | undefined;
  drawing: ReturnType<typeof sheetMap>;
  address: AtlasReference;
  source: NonNullable<ReturnType<typeof useAtlasSource>['data']>;
  progress: ReturnType<typeof useExploration> | null;
  expanded: boolean;
  embedded: boolean;
  changeMap: (view: MapView) => void;
};

function Drawing({
  atlas,
  sheet,
  visit,
  source,
  event,
  drawing,
  address,
  index,
  progress,
  expanded,
  embedded,
  changeMap,
  reveal,
  openSheet,
  openEvent,
}: DrawingProps) {
  const { map, view, bindings, hidden, closed, prompt, missing } = drawing;
  const target = (key: string) => atlasTarget(sheet.key, key, bindings.get(key));
  const place = (key: string) => JSON.stringify([sheet.key, key, target(key)]);
  function portalFor(key: string) {
    const to = bindings.get(key)?.to;
    return to && index.available.find((item) => item.key === to);
  }
  return (
    <PreviewImages.Provider value={(id) => (map.upload === id && source.image?.id === id ? source.image : null)}>
      {event?.marker && !closed && !missing ? <EventDetails event={event} linked={!!progress} /> : null}
      {closed ? (
        <Button
          type="button"
          size="sm"
          className={action}
          variant="outline"
          onClick={() => changeMap({ ...view, layers: new Set(view.layers).add(closed.key) })}
        >
          {closed.spoiler ? (
            <>
              <EyeOff aria-hidden />
              {m.editor_behavior_spoiler()} ·{' '}
            </>
          ) : null}
          {m.atlas_reader_show_layer({ layer: closed.label })}
        </Button>
      ) : prompt ? (
        <RevealButton item={prompt} reveal={reveal} label={m.atlas_reader_reveal_target()} />
      ) : missing ? (
        <p role="status">{m.atlas_reader_missing_marker()}</p>
      ) : null}
      {hidden.length ? (
        <NativeDisclosure label={m.atlas_reader_hidden_markers({ count: hidden.length })}>
          <div className="flex max-h-48 flex-wrap gap-1.5 overflow-auto">
            {hidden.map((item) => (
              <RevealButton
                key={item.marker}
                item={item}
                reveal={() => {
                  reveal(item);
                  changeMap({ ...view, selection: item.marker, query: '', hide: false, notesOnly: false });
                }}
                label={m.atlas_reader_reveal_marker({ number: sheet.bindings.indexOf(item) + 1 })}
              />
            ))}
          </div>
        </NativeDisclosure>
      ) : null}
      <MapExplorer
        key={visit.step}
        map={map}
        view={view}
        onChange={changeMap}
        expanded={expanded}
        wide={!embedded}
        editing={!progress}
        position={visit.position}
        progress={
          progress
            ? { ...progress, target, hasDraft: (key) => progress.hasDraft(place(key)) }
            : undefined
        }
        destination={(marker) => {
          const portal = portalFor(marker.key);
          return portal && !index.gates.get(portal.key) ? sheetName(portal) : undefined;
        }}
        details={(marker) => {
          const portal = portalFor(marker.key);
          return (
            <>
              {portal ? (
                <Button
                  type="button"
                  data-atlas-portal
                  className={action + ' scroll-my-32'}
                  size="sm"
                  onClick={() => openSheet(portal.key, marker.key)}
                >
                  {index.gates.get(portal.key) ? m.atlas_reader_hidden_portal() : <bdi>{sheetName(portal)}</bdi>}
                  <ArrowRight aria-hidden />
                </Button>
              ) : null}
              <PlaceHistory index={index} visit={visit} target={target(marker.key)} openEvent={openEvent} />
              {progress?.note(target(marker.key), place(marker.key))}
            </>
          );
        }}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {embedded && index.sheets.size === 1 ? <strong>{sheetName(sheet)}</strong> : null}
        <a
          href={sourceHref(source, index.paths.get(sheet.key)!, address.marker, event)}
          target="_blank"
          rel="noopener noreferrer"
          title={m.revision_history_new_tab()}
          className="ui-touch-target inline-flex min-w-0 basis-48 grow flex-wrap gap-x-1 text-muted-foreground hover:text-foreground"
        >
          <span>{m.atlas_reader_source()} ·</span>
          <bdi className="underline underline-offset-4 wrap-anywhere">{map.title}</bdi>
          <ArrowUpRight aria-hidden className="size-4 shrink-0" />
          <span className="sr-only">{m.revision_history_new_tab()}</span>
        </a>
        {progress ? (
          <PlaceLink key={JSON.stringify([atlas.version, address])} atlas={atlas} address={address} source={source} />
        ) : null}
      </div>
    </PreviewImages.Provider>
  );
}

function PlaceHistory({
  index,
  visit,
  target,
  openEvent,
}: Pick<Navigation, 'index' | 'visit' | 'openEvent'> & { target: string }) {
  const events = index.byPlace.get(target);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = list.current;
    const active = box?.querySelector<HTMLElement>('[aria-current="step"]');
    if (box && active) box.scrollTop = active.offsetTop - (box.clientHeight - active.offsetHeight) / 2;
  }, [events, visit.event]);
  if (!events?.length) return null;
  const acrossSheets = events.some((item) => item.sheet !== visit.sheet);
  return (
    <div role="group" aria-label={m.atlas_reader_related()}>
      <strong className="text-xs text-muted-foreground">{m.atlas_reader_related()}</strong>
      <div ref={list} className="relative max-h-48 overflow-auto">
        {events.map((item) => (
          <EventLink
            key={item.key}
            event={item}
            place
            sheet={acrossSheets ? index.sheets.get(item.sheet) : undefined}
            active={visit.event === item.key}
            onOpen={(entry) => openEvent(entry, 'place')}
          />
        ))}
      </div>
    </div>
  );
}

type PlaceProps = Pick<DrawingProps, 'atlas' | 'address' | 'source'>;

function OpenPlace({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={m.books_catalogue_new_tab()}
      className="ui-touch-target inline-flex items-center gap-1 font-medium hover:underline"
    >
      {m.atlas_reader_link()}
      <ArrowUpRight className="size-4" aria-hidden />
      <span className="sr-only">{m.books_catalogue_new_tab()}</span>
    </a>
  );
}

function PlaceLink(props: PlaceProps) {
  const { atlas, address } = props;
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  if (atlas.retired || atlas.published === null || atlas.visibility === 'private')
    return <OpenPlace href={atlasHref(address)} />;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" className={action} />}>
        <Share2 aria-hidden />
        {m.atlas_reader_share()}
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] gap-4 overflow-auto overscroll-contain wrap-anywhere"
        initialFocus={heading}
        render={(popup, state) => (
          <>
            {/* MapFrame owns an outer dialog even when collapsed. Cover the reader's notes behind this preview. */}
            {state.nested ? (
              <DialogOverlay
                forceRender
                className="bg-muted supports-backdrop-filter:bg-background/80 supports-backdrop-filter:backdrop-blur-lg"
              />
            ) : null}
            <div {...popup} />
          </>
        )}
      >
        <DialogTitle ref={heading} tabIndex={-1} className="pe-7 outline-none">
          {m.atlas_reader_share()}
        </DialogTitle>
        {open ? <PlacePreview {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PlacePreview({ atlas, address, source }: PlaceProps) {
  // Editors can see unpublished drafts between releases. Ask for this exact revision as a reader.
  const remote = useAtlasRelease(atlas.editable ? address : null);
  const release = atlas.editable ? remote.data : atlas;
  if (atlas.editable && (remote.status === 'loading' || remote.status === 'idle'))
    return <p role="status">{m.candidate_loading()}</p>;
  if (!release || !matchesRelease(address, release))
    return (
      <>
        <DialogDescription role="status">
          {remote.status === 'error' ? m.dependency_unavailable_message() : m.atlas_reader_share_unavailable()}
        </DialogDescription>
        <Button type="button" variant="outline" className="ui-control w-fit" onClick={remote.retry}>
          {m.document_image_retry()}
        </Button>
      </>
    );
  const { sheet, marker } = sharedPlace(release.definition, address, source.map);
  const href = atlasCopyHref(release, address);
  return (
    <>
      <div className="min-w-0 space-y-1">
        <p className="text-muted-foreground">
          {versionLabel(release.revision)} ·{' '}
          {release.realmId ? m.atlas_gallery_members() : m.library_visibility_public()}
        </p>
        <p className="text-base font-semibold">
          <bdi>{release.title}</bdi>
        </p>
        {sheet ? (
          <p>
            <bdi>{sheetName(sheet)}</bdi>
          </p>
        ) : null}
        {marker ? (
          <p className="flex items-center gap-1.5">
            <MapPin aria-hidden className="size-4 shrink-0" />
            <bdi>
              {marker.label?.trim() || m.atlas_embed_marker_number({ number: source.map.markers.indexOf(marker) + 1 })}
            </bdi>
          </p>
        ) : null}
        <p className="tabular-nums">
          <bdi>{release.definition.calendar}</bdi> {address.at}
          {address.branch ? (
            <>
              {' '}
              · <bdi>{address.branch}</bdi>
            </>
          ) : null}
        </p>
        {!sheet || (address.marker && !marker) ? <p>{m.atlas_reader_share_hidden()}</p> : null}
      </div>
      <DialogDescription>{m.atlas_reader_share_note()}</DialogDescription>
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2">
        <CopyLink key={href} href={href} />
        <OpenPlace href={href} />
      </div>
    </>
  );
}

function EventDetails({ event, linked }: { event: AtlasEvent; linked: boolean }) {
  const id = event.subjectId;
  const records = usePreviews(id ? [id] : []);
  return (
    <div aria-live="polite" className="space-y-1 border-s-2 border-primary ps-3">
      <strong>
        {event.at ?? m.footprint_undated()} · <bdi>{event.title}</bdi>
      </strong>
      {event.note ? <p className="whitespace-pre-wrap">{event.note}</p> : null}
      {id &&
        (records.error(id) ? (
          <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={records.retry}>
            {m.document_image_retry()}
          </Button>
        ) : (
          <Preview
            placement="standalone"
            entry={{ subjectId: id, style: { size: 64 } }}
            record={records.get(id)}
            linked={linked}
          />
        ))}
    </div>
  );
}
