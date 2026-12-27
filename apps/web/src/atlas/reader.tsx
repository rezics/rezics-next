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
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ArrowRight, ArrowUpRight, EyeOff, Link2, MapPin } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PreviewImages } from '../editor/preview-images';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { CopyDiscussionLink } from '../threads/copy-discussion-link';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { MapExplorer, MapFrame } from '../threads/subject-boards/map-reader';
import type { MapView } from '../threads/subject-boards/map-reading';
import { Preview } from '../threads/subject-boards/preview';
import { PreviewScope, usePreviews } from '../threads/subject-boards/preview-scope';
import { atlasHref, useAtlasSession } from './api';
import { useAtlasDisclosure } from './disclosure';
import { useExploration } from './progress';
import {
  ascend,
  atlasIndex,
  eventVisit,
  firstVisit,
  follow,
  passageClues,
  sheetMap,
  viewReference,
  visitSheet,
  type Visit,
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
import { useAtlasSource } from './sources';

type ReaderProps = {
  header?: (ref: AtlasReference) => React.ReactNode;
  atlas: AtlasDetail;
  view?: AtlasReference | undefined;
  embedded?: boolean | undefined;
  preview?: boolean | undefined;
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
  const index = useMemo(() => atlasIndex(definition, { at, branch }, context), [definition, at, branch, context]);
  const sheet = index.available.find((item) => item.key === visit.sheet);
  const gate = index.gates.get(visit.sheet);
  const active = sheet && !gate ? sheet : null;
  const source = useAtlasSource(active?.source ?? null);
  const event = index.events.find((item) => item.key === visit.event);
  const destination = useRef<HTMLDivElement>(null);
  const moving = useRef<'sheet' | 'portal' | 'waiting' | null>(null);
  useLayoutEffect(() => {
    const root = destination.current;
    const move = moving.current;
    if (!root || !move) return;
    const document = root.ownerDocument;
    moving.current = null;
    if (move === 'waiting' && document.activeElement !== root) return;
    const link = move !== 'sheet' && root.querySelector<HTMLElement>('[data-atlas-portal]');
    if (link) {
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (move !== 'waiting') {
      root.focus({ preventScroll: true });
      root.scrollIntoView({ block: 'start' });
    }
    if (move === 'sheet' || !active || (source.status !== 'loading' && source.status !== 'idle')) return;
    // Wait for a fresh source read on Back. Do not take focus after a newer gesture.
    moving.current = 'waiting';
    const controller = new AbortController();
    const cancel = () => {
      moving.current = null;
    };
    for (const event of ['keydown', 'pointerdown', 'focusin', 'wheel'])
      document.addEventListener(event, cancel, { capture: true, signal: controller.signal });
    return () => controller.abort();
  }, [trail, source.status]);

  function navigate(next: Visit[]) {
    const via = trail[next.length]?.enteredVia;
    moving.current = via && via === next.at(-1)?.selection ? 'portal' : 'sheet';
    setTrail(next);
  }
  const replace = (next: Visit) => setTrail([...trail.slice(0, -1), next]);
  const reveal = (item: AtlasWindow) => setRevealed(new Set(revealed).add(item));
  const openSheet = (key: string, enteredVia?: string) =>
    navigate(follow(trail, { ...visitSheet(visit, key), enteredVia }));
  const openEvent = (event: AtlasEvent) => navigate(follow(trail, eventVisit(visit, event)));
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
      {header?.(ref)}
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
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={action}
                      onClick={() => navigate(follow(trail, firstVisit(definition)))}
                    >
                      {m.atlas_reader_start()}
                    </Button>
                  </div>
                ) : gate ? (
                  <RevealButton item={gate} label={m.atlas_reader_reveal_sheet()} reveal={reveal} />
                ) : source.data && active && drawing ? (
                  <Drawing
                    {...navigation}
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
  function portalFor(key: string) {
    const to = bindings.get(key)?.to;
    return to && index.available.find((item) => item.key === to);
  }
  const href = progress ? atlasHref(address) : null;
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
          progress ? { visited: progress.visited, notes: progress.notes, toggle: progress.toggle, target } : undefined
        }
        destination={(marker) => {
          const portal = portalFor(marker.key);
          return portal && !index.gates.get(portal.key) ? sheetName(portal) : undefined;
        }}
        details={(marker) => {
          const portal = portalFor(marker.key);
          const events = index.events.filter((item) => item.sheet === sheet.key && item.marker === marker.key);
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
              {events.length ? (
                <div role="group" aria-label={m.atlas_reader_related()} className="max-h-44 overflow-auto">
                  <strong className="text-xs text-muted-foreground">{m.atlas_reader_related()}</strong>
                  {events.map((item) => (
                    <EventLink key={item.key} event={item} active={event === item} onOpen={openEvent} />
                  ))}
                </div>
              ) : null}
              {progress?.note(target(marker.key))}
            </>
          );
        }}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {embedded && index.sheets.size === 1 ? <strong>{sheetName(sheet)}</strong> : null}
        <a
          href={exactRevisionHref(sheet.source, getLocale())}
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
        {href ? (
          <div className="flex flex-wrap items-center gap-1">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title={m.books_catalogue_new_tab()}
              className="inline-flex min-h-9 items-center gap-1 font-medium hover:underline"
            >
              <Link2 className="size-4" aria-hidden />
              {m.atlas_reader_link()}
            </a>
            <CopyDiscussionLink href={href} copyOnly />
          </div>
        ) : null}
      </div>
    </PreviewImages.Provider>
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
