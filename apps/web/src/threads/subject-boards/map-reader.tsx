import type { MapMarker, SubjectMap } from '@rezics/document';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowRight, Check, EyeOff, Expand, Layers, NotebookPen, PenLine, Search, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useAtlasSession } from '../../atlas/reader-session';
import { postExplorationId, useExploration } from '../../atlas/progress';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { CopyDiscussionLink } from '../copy-discussion-link';
import { MapCanvas, MapSymbol } from './map-canvas';
import {
  initialMapView,
  linkedMapView,
  mapChecks,
  markerHref,
  searchMarkers,
  toggleKey,
  visibleMarkers,
  type MapSource,
  type MapView,
  type MapViewport,
} from './map-reading';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

type Props = { map: SubjectMap; source?: MapSource | undefined; immutable?: boolean; editing?: boolean };
const action = 'ui-control-sm';

export function MapReader(props: Props) {
  const { identity } = useAtlasSession();
  return <Explore key={JSON.stringify([identity, props.source])} {...props} />;
}

function Explore({ map, source, immutable, editing }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const position = useRef<MapViewport | null>(null);
  const [view, change] = useState(() => initialMapView(map));
  const active = source && !editing ? postExplorationId(source) : null;
  const progress = useExploration(active);

  useEffect(() => {
    if (!immutable || !source) return;
    const follow = () => {
      const linked = linkedMapView(source, map, window.location.hash);
      if (!linked) return;
      change(linked);
      root.current?.scrollIntoView?.({ block: 'center' });
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [immutable, source?.occurrenceId, map]);

  return (
    <MapFrame title={map.title} root={root}>
      {(expanded) => (
        <>
          <MapExplorer
            map={map}
            source={source}
            editing={editing}
            expanded={expanded}
            view={view}
            position={position}
            onChange={change}
            progress={active ? progress : undefined}
            details={(marker) => progress.note(marker.key)}
          />
          {progress.controls}
        </>
      )}
    </MapFrame>
  );
}

type ExplorerProps = {
  map: SubjectMap;
  source?: MapSource | undefined;
  editing?: boolean | undefined;
  expanded: boolean;
  wide?: boolean;
  view: MapView;
  onChange: (view: MapView) => void;
  position?: RefObject<MapViewport | null> | undefined;
  progress?:
    | {
        visited: ReadonlySet<string>;
        notes: ReadonlyMap<string, string>;
        toggle: (target: string) => void;
        target?: (marker: string) => string;
        hasDraft: (marker: string) => boolean;
      }
    | undefined;
  destination?: (marker: MapMarker) => string | undefined;
  details?: (marker: MapMarker) => ReactNode;
};

export function MapExplorer({
  map,
  source,
  editing,
  expanded,
  wide,
  view,
  onChange,
  position,
  progress,
  destination,
  details: extra,
}: ExplorerProps) {
  const { layers, selection, query, hide, notesOnly } = view;
  const [showLayers, toggleLayers] = useState(false);
  const controls = useId();
  const search = useRef<HTMLInputElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const pending = useRef<'detail' | 'list' | 'group' | 'note' | null>(null);
  const [nearby, group] = useState<ReadonlySet<string> | null>(null);
  function select(key: string | null) {
    if (key === null) opener.current = selection;
    if (key === selection && key) {
      detail.current?.focus();
      return;
    }
    pending.current = key ? 'detail' : 'list';
    if (key && nearby && !nearby.has(key)) group(null);
    onChange({ ...view, selection: key });
  }
  const reset = () => {
    group(null);
    onChange(initialMapView(map));
    search.current?.focus();
  };
  const allowed = visibleMarkers(map, layers);
  const {
    checked: visited,
    notes,
    count,
    total,
  } = mapChecks(allowed, progress?.visited ?? new Set<string>(), progress?.target, progress?.notes);
  const ids = allowed.flatMap((marker) => (marker.subjectId ? [marker.subjectId] : []));
  const records = usePreviews(ids);
  const layerIndex = new Map(map.layers.map((layer) => [layer.key, layer]));
  const label = (marker: MapMarker) =>
    marker.label?.trim() ||
    records.get(marker.subjectId)?.title ||
    (records.get(marker.subjectId) === undefined ? m.candidate_loading() : m.footprint_unknown_subject());
  const found = searchMarkers(allowed, query, (id) => records.get(id)?.title, notes, destination);
  const results = found.filter(
    (marker) => (!hide || !visited.has(marker.key)) && (!notesOnly || notes.has(marker.key)),
  );
  const matches = nearby ? results.filter((marker) => nearby.has(marker.key)) : results;
  const occurrences = new Map<string, number>();
  for (const marker of matches) occurrences.set(label(marker), (occurrences.get(label(marker)) ?? 0) + 1);
  const selected = results.find((marker) => marker.key === selection);
  // Search and personal filters may close the editor. Only currently disclosed
  // markers on enabled layers can offer a return, even for shared objectives.
  const unfinished = progress ? allowed.filter((marker) => marker !== selected && progress.hasDraft(marker.key)) : [];
  function resume(marker: MapMarker) {
    pending.current = 'note';
    group(null);
    onChange({
      ...view,
      selection: marker.key,
      query: found.includes(marker) ? query : '',
      hide: hide && !visited.has(marker.key),
      notesOnly: notesOnly && notes.has(marker.key),
    });
  }
  const target = map.markers.find((marker) => marker.key === selection);
  const concealed = target && !layers.has(target.layer) ? layerIndex.get(target.layer) : undefined;
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<string | null>(null);
  useLayoutEffect(() => {
    const move = pending.current;
    if (!move) return;
    pending.current = null;
    if (move === 'note') {
      const input = detail.current?.querySelector('textarea');
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: 'center' });
      return;
    }
    const target =
      move === 'detail'
        ? detail.current
        : move === 'group'
          ? (list.current?.querySelector('button[data-marker]') as HTMLButtonElement | undefined)
          : (Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button[data-marker]') ?? []).find(
              (item) => item.dataset.marker === opener.current,
            ) ?? search.current);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [selection, selected?.key, nearby]);

  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = row.offsetTop - (box.clientHeight - row.offsetHeight) / 2;
  }, [selected, expanded]);

  const filters = (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={m.subject_map_layers()}>
      {map.layers.map((layer) => {
        const active = layers.has(layer.key);
        return (
          <Button
            type="button"
            size="sm"
            className={action}
            key={layer.key}
            aria-pressed={active}
            variant={active ? 'secondary' : 'outline'}
            onClick={() =>
              onChange({
                ...view,
                layers: toggleKey(layers, layer.key),
                selection: active && target?.layer === layer.key ? null : selection,
              })
            }
          >
            <span
              className="size-2.5 shrink-0 rounded-full ring-1 ring-foreground/25"
              style={{ backgroundColor: layer.color }}
            />
            <MapSymbol icon={layer.icon} />
            {layer.spoiler ? (
              <>
                <EyeOff aria-hidden />
                {m.editor_behavior_spoiler()} ·{' '}
              </>
            ) : null}
            <bdi>{layer.label}</bdi>
            {active ? <Check aria-hidden /> : null}
          </Button>
        );
      })}
      <Button type="button" size="sm" className={action} variant="ghost" onClick={reset}>
        {m.board_discussion_reset()}
      </Button>
    </div>
  );
  const details = selected ? (
    <div
      ref={detail}
      tabIndex={-1}
      role="group"
      aria-label={label(selected)}
      className="min-w-0 scroll-my-24 space-y-2 border-b py-2 rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && e.target === e.currentTarget) {
          e.preventDefault();
          e.stopPropagation();
          select(null);
        }
      }}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="me-auto min-w-0 text-xs text-muted-foreground wrap-anywhere">
          {layerIndex.get(selected.layer)?.label} ·{' '}
          {
            { point: m.subject_map_edit_pin(), path: m.subject_map_edit_route(), area: m.subject_map_edit_region() }[
              selected.shape
            ]
          }
        </span>
        {source ? (
          <CopyDiscussionLink copyOnly href={markerHref(source, map.markers.indexOf(selected) + 1, getLocale())} />
        ) : null}
        <Button
          className="ui-touch-target"
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={m.editor_workbench_close()}
          onClick={() => select(null)}
        >
          <X aria-hidden />
        </Button>
      </div>
      {selected.subjectId ? (
        <Preview
          entry={{
            subjectId: selected.subjectId,
            ...(selected.label ? { label: selected.label } : {}),
            style: { size: 64 },
          }}
          placement="standalone"
          linked={!editing}
          record={records.get(selected.subjectId)}
        />
      ) : (
        <strong className="block wrap-anywhere">{selected.label}</strong>
      )}
      {selected.note ? <div className="whitespace-pre-wrap wrap-anywhere">{selected.note}</div> : null}
      {progress ? (
        <label className="flex min-h-9 cursor-pointer items-center gap-2">
          <NativeCheckbox
            checked={visited.has(selected.key)}
            onChange={() => {
              progress.toggle(progress.target?.(selected.key) ?? selected.key);
              if (hide) select(null);
            }}
          />
          {m.subject_map_visited()}
        </label>
      ) : null}
      {extra?.(selected)}
    </div>
  ) : source && concealed?.spoiler ? (
    <p role="status">{m.subject_map_hidden({ layer: concealed.label })}</p>
  ) : null;
  const index = (
    <div
      className={
        (query.trim() || nearby) && !selected
          ? 'order-first min-w-0 space-y-2 @3xl/interactive-map:order-last'
          : 'min-w-0 space-y-2'
      }
    >
      {details}
      {nearby && !selected ? (
        <div className="flex items-center justify-between gap-2">
          <strong>{m.subject_map_nearby({ count: matches.length })}</strong>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target"
            aria-label={m.editor_workbench_close()}
            onClick={() => {
              group(null);
              search.current?.focus();
            }}
          >
            <X aria-hidden />
          </Button>
        </div>
      ) : null}
      {progress ? (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{m.subject_map_progress({ count, total })}</span>
          {notesOnly || notes.size ? (
            <label className="flex min-h-8 cursor-pointer items-center gap-2">
              <NativeCheckbox
                checked={notesOnly}
                onChange={() =>
                  onChange({
                    ...view,
                    notesOnly: !notesOnly,
                    selection: selection && notes.has(selection) ? selection : null,
                  })
                }
              />
              {m.atlas_progress_notes_only()}
            </label>
          ) : null}
          <label className="flex cursor-pointer items-center gap-2 min-h-8">
            <NativeCheckbox
              checked={hide}
              onChange={() =>
                onChange({
                  ...view,
                  hide: !hide,
                  selection: selected && visited.has(selected.key) ? null : selection,
                })
              }
            />
            {m.subject_map_hide_visited()}
          </label>
        </div>
      ) : null}
      {ids.some(records.error) ? (
        <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => records.retry()}>
          {m.document_image_retry()}
        </Button>
      ) : null}
      <div
        ref={list}
        role="group"
        aria-label={m.subject_map_markers()}
        className="relative max-h-60 min-w-0 overflow-auto"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-marker]'));
          const at = buttons.indexOf(event.target as HTMLButtonElement);
          if (at < 0) return;
          event.preventDefault();
          if (at === 0 && event.key === 'ArrowUp') search.current?.focus();
          else buttons[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
        }}
      >
        {matches.map((marker) => {
          const layer = layerIndex.get(marker.layer)!;
          const to = destination?.(marker);
          const hint = marker.note && (query.trim() || (occurrences.get(label(marker)) ?? 0) > 1) ? marker.note : null;
          return (
            <Button
              key={marker.key}
              data-marker={marker.key}
              type="button"
              size="sm"
              variant={selected === marker ? 'secondary' : 'ghost'}
              className="ui-control-sm w-full scroll-my-24 justify-start gap-2 rounded-lg px-2 text-start"
              aria-pressed={selected === marker}
              onClick={() => select(marker.key)}
            >
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full border-2"
                style={{ borderColor: layer.color }}
              >
                <MapSymbol icon={layer.icon} />
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">
                <bdi>{label(marker)}</bdi>
                {to ? (
                  <span className="flex items-center gap-1 text-xs">
                    <ArrowRight aria-hidden className="size-3 shrink-0" />
                    <bdi>{to}</bdi>
                  </span>
                ) : hint ? (
                  <bdi className="line-clamp-2 text-xs text-muted-foreground font-normal">{hint}</bdi>
                ) : null}
              </span>
              {progress?.hasDraft(marker.key) && <PenLine aria-label={m.atlas_progress_unsaved()} />}
              {notes.has(marker.key) ? <NotebookPen aria-label={m.atlas_progress_note()} /> : null}
              {visited.has(marker.key) ? <Check aria-label={m.subject_map_visited()} /> : null}
              <span className="max-w-1/3 text-xs font-normal text-muted-foreground wrap-anywhere">{layer.label}</span>
            </Button>
          );
        })}
        {!matches.length ? (
          <div role="status" className="flex flex-wrap items-center gap-2 py-2">
            {layers.size ? m.subject_map_empty() : m.subject_map_no_layers()}
            <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={reset}>
              {m.board_discussion_reset()}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
  return (
    <div className="@container/interactive-map min-w-0 space-y-2 text-sm leading-snug">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative block min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={search}
            className="ps-9"
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={m.subject_map_find_place()}
            aria-label={m.subject_map_find_place()}
            aria-description={m.subject_map_search()}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
              event.preventDefault();
              if (event.key === 'Enter' && matches.length === 1) select(matches[0]!.key);
              else list.current?.querySelector<HTMLButtonElement>('button[data-marker]')?.focus();
            }}
            onChange={(event) => {
              group(null);
              onChange({ ...view, query: event.target.value, selection: null });
            }}
          />
        </label>
        <Button
          className="ui-control-sm"
          size="sm"
          variant="outline"
          type="button"
          aria-expanded={showLayers}
          aria-controls={controls}
          onClick={() => toggleLayers(!showLayers)}
        >
          <Layers aria-hidden />
          <span className="@max-[19rem]/interactive-map:sr-only">{m.subject_map_layers()}</span>{' '}
          <span className="tabular-nums">
            {layers.size}/{map.layers.length}
          </span>
        </Button>
      </div>
      {unfinished.length === 1 ? (
        <Button type="button" size="sm" variant="outline" className={action} onClick={() => resume(unfinished[0]!)}>
          <PenLine aria-hidden />
          {m.atlas_progress_resume_note()}
        </Button>
      ) : unfinished.length > 1 ? (
        <NativeDisclosure label={m.atlas_progress_resume_note()}>
          <div className="grid min-w-0 gap-1">
            {unfinished.map((marker) => {
              const to = destination?.(marker);
              return (
                <Button
                  key={marker.key}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ui-control-sm h-auto justify-start whitespace-normal text-start wrap-anywhere"
                  onClick={() => resume(marker)}
                >
                  <PenLine aria-hidden />
                  <span className="min-w-0">
                    <bdi>
                      {allowed.indexOf(marker) + 1}. {label(marker)} · {layerIndex.get(marker.layer)?.label}
                    </bdi>
                    {(to || marker.note) && (
                      <bdi className="line-clamp-2 text-xs text-muted-foreground font-normal">
                        {to ? '→ ' + to : marker.note}
                      </bdi>
                    )}
                  </span>
                </Button>
              );
            })}
          </div>
        </NativeDisclosure>
      ) : null}
      <div id={controls} hidden={!showLayers}>
        {filters}
      </div>
      <div
        className={
          expanded || wide
            ? 'grid min-w-0 items-start gap-3 @3xl/interactive-map:grid-cols-[minmax(0,1fr)_minmax(16rem,32%)]'
            : 'grid min-w-0 gap-2'
        }
      >
        <MapCanvas
          map={{ ...map, markers: results }}
          selected={selected?.key ?? null}
          onGroup={(markers) => {
            pending.current = 'group';
            group(new Set(markers.map((marker) => marker.key)));
            if (selection) onChange({ ...view, selection: null });
          }}
          onSelect={select}
          position={position}
          label={(marker) => (notes.has(marker.key) ? label(marker) + ' · ' + m.atlas_progress_note() : label(marker))}
          noted={new Set(notes.keys())}
          visited={visited}
          expanded={expanded}
        />
        {index}
      </div>
    </div>
  );
}

export function MapFrame({
  toolbar,
  title,
  summary,
  root: suppliedRoot,
  children,
}: {
  title: string;
  toolbar?: ReactNode;
  summary?: (() => ReactNode) | undefined;
  root?: RefObject<HTMLDivElement | null>;
  children: (expanded: boolean) => ReactNode;
}) {
  const localRoot = useRef<HTMLDivElement>(null);
  const root = suppliedRoot ?? localRoot;
  const [expanded, expand] = useState(false);
  const height = useRef<number>(0);
  return (
    <div
      ref={root}
      className="min-w-0 space-y-2 rounded-xl bg-muted/20 p-2 text-start sm:p-3"
      data-slot="subject-map"
      style={expanded ? { minHeight: height.current } : undefined}
    >
      <Dialog
        open={expanded}
        onOpenChange={(next) => {
          if (next) height.current = root.current?.offsetHeight ?? 0;
          expand(next);
        }}
      >
        <div className="flex items-center gap-2">
          {toolbar ? (
            <div className="me-auto min-w-0">{toolbar}</div>
          ) : (
            <strong className="me-auto min-w-0 wrap-anywhere">{title}</strong>
          )}
          <DialogTrigger render={<Button type="button" variant="ghost" size="sm" className={action} />}>
            <Expand aria-hidden />
            <span>{m.subject_map_expand()}</span>
          </DialogTrigger>
        </div>
        {expanded ? (
          <DialogContent className="max-h-[96dvh] max-w-[98dvw] gap-3 overflow-auto overscroll-contain rounded-xl p-4 sm:max-w-[96dvw]">
            <DialogTitle className="pe-10 wrap-anywhere">{title}</DialogTitle>
            {children(true)}
          </DialogContent>
        ) : summary ? (
          summary()
        ) : (
          children(false)
        )}
      </Dialog>
    </div>
  );
}
