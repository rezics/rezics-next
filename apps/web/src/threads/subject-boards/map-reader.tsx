import type { MapMarker, SubjectMap } from '@rezics/document';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Check, EyeOff, Maximize, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { browserSessionOwner, cachedBrowserSession } from '../../reader/lifetime/index';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { CopyDiscussionLink } from '../copy-discussion-link';
import { MapCanvas, MapSymbol, type MapViewport } from './map-canvas';
import {
  initialMapView,
  mapChecks,
  markerHref,
  markerTarget,
  progressKey,
  readProgress,
  searchMarkers,
  toggleKey,
  writeProgress,
  type MapSource,
  type MapView,
} from './map-reading';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

type Props = { map: SubjectMap; source?: MapSource | undefined; immutable?: boolean; editing?: boolean };
const action = 'h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';

export function MapReader(props: Props) {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const session = owner.client && cachedBrowserSession(owner.client);
  const storageKey =
    props.source && session?.state === 'signed-in' && session.subject
      ? progressKey(props.source, session.subject)
      : null;
  return (
    <Explore
      key={JSON.stringify([props.source?.revisionId, props.source?.occurrenceId, storageKey, getLocale()])}
      {...props}
      storageKey={storageKey}
    />
  );
}

function useProgress(map: SubjectMap, key: string | null) {
  const [visited, setVisited] = useState(() => new Set<string>());
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!key) return;
    try {
      setVisited(readProgress(map, window.localStorage.getItem(key)));
      setSaved(true);
    } catch {
      setSaved(false);
    }
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setVisited(readProgress(map, event.newValue));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [map, key]);
  function toggle(marker: string) {
    const next = toggleKey(visited, marker);
    setVisited(next);
    if (!key) return;
    try {
      if (next.size) window.localStorage.setItem(key, writeProgress(map, next));
      else window.localStorage.removeItem(key);
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }
  return { visited, saved, toggle };
}

function Explore({ map, source, immutable, editing, storageKey }: Props & { storageKey: string | null }) {
  const root = useRef<HTMLDivElement>(null);
  const [view, change] = useState(() => initialMapView(map));
  const progress = useProgress(map, storageKey);

  useEffect(() => {
    if (!immutable || !source) return;
    const follow = () => {
      const item = markerTarget(source, map, window.location.hash);
      if (!item) return;
      change({ ...initialMapView(map), selection: item.key });
      root.current?.scrollIntoView?.({ block: 'center' });
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [immutable, source?.occurrenceId, map]);

  return (
    <MapFrame title={map.title} root={root}>
      {(expanded) => (
        <MapExplorer
          map={map}
          source={source}
          editing={editing}
          expanded={expanded}
          view={view}
          onChange={change}
          progress={editing ? undefined : progress}
        />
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
        toggle: (target: string) => void;
        target?: (marker: string) => string;
        saved?: boolean;
      }
    | undefined;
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
  details: extra,
}: ExplorerProps) {
  const { layers, selection, query, hide } = view;
  const select = (key: string | null) => onChange({ ...view, selection: key });
  const reset = () => onChange(initialMapView(map));
  const allowed = map.markers.filter((marker) => layers.has(marker.layer));
  const {
    checked: visited,
    count,
    total,
  } = mapChecks(allowed, progress?.visited ?? new Set<string>(), progress?.target);
  const ids = allowed.flatMap((marker) => (marker.subjectId ? [marker.subjectId] : []));
  const records = usePreviews(ids);
  const layerIndex = new Map(map.layers.map((layer) => [layer.key, layer]));
  const label = (marker: MapMarker) =>
    marker.label?.trim() ||
    records.get(marker.subjectId)?.title ||
    (records.get(marker.subjectId) === undefined ? m.candidate_loading() : m.footprint_unknown_subject());
  const results = searchMarkers(allowed, query, (id) => records.get(id)?.title).filter(
    (marker) => !hide || !visited.has(marker.key),
  );
  const selected = results.find((marker) => marker.key === selection);
  const target = map.markers.find((marker) => marker.key === selection);
  const concealed = target && !layers.has(target.layer) ? layerIndex.get(target.layer) : undefined;
  const list = useRef<HTMLDivElement>(null);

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
    <div className="min-w-0 space-y-2 border-b py-2" aria-live="polite">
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
    <div className="min-w-0 space-y-2">
      {details}
      <label className="relative block">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          className="ps-9"
          type="search"
          value={query}
          placeholder={m.subject_map_search()}
          aria-label={m.subject_map_search()}
          onKeyDown={(event) => {
            if (editing && event.key === 'Enter') event.preventDefault();
          }}
          onChange={(event) => onChange({ ...view, query: event.target.value, selection: null })}
        />
      </label>
      {progress ? (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>
            {m.subject_map_progress({ count, total })}
            {progress.saved === undefined ? null : (
              <> · {progress.saved ? m.subject_map_device() : m.subject_map_visit()}</>
            )}
          </span>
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
        <Button type="button" size="sm" variant="outline" onClick={() => records.retry()}>
          {m.document_image_retry()}
        </Button>
      ) : null}
      <div
        ref={list}
        role="group"
        aria-label={m.subject_map_markers()}
        className="relative max-h-60 min-w-0 overflow-auto"
      >
        {results.map((marker) => {
          const layer = layerIndex.get(marker.layer)!;
          return (
            <Button
              key={marker.key}
              type="button"
              size="sm"
              variant={selected === marker ? 'secondary' : 'ghost'}
              className="h-auto min-h-11 w-full justify-start gap-2 rounded-lg px-2 text-start whitespace-normal"
              aria-pressed={selected === marker}
              onClick={() => select(marker.key)}
            >
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full border-2"
                style={{ borderColor: layer.color }}
              >
                <MapSymbol icon={layer.icon} />
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">{label(marker)}</span>
              {visited.has(marker.key) ? <Check aria-label={m.subject_map_visited()} /> : null}
              <span className="max-w-1/3 text-xs font-normal text-muted-foreground wrap-anywhere">{layer.label}</span>
            </Button>
          );
        })}
        {!results.length ? (
          <div role="status" className="flex flex-wrap items-center gap-2 py-2">
            {layers.size ? m.subject_map_empty() : m.subject_map_no_layers()}
            <Button type="button" size="sm" variant="outline" onClick={reset}>
              {m.board_discussion_reset()}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
  return (
    <div className="@container/interactive-map min-w-0 space-y-2 text-sm leading-snug">
      {filters}
      <div
        className={
          expanded || wide
            ? 'grid min-w-0 items-start gap-3 @3xl/interactive-map:grid-cols-[minmax(0,1fr)_minmax(16rem,32%)]'
            : 'space-y-1'
        }
      >
        <MapCanvas
          map={{ ...map, markers: results }}
          selected={selected?.key ?? null}
          onSelect={select}
          position={position}
          label={label}
          visited={visited}
          expanded={expanded}
        />
        {index}
      </div>
    </div>
  );
}

export function MapFrame({
  title,
  root: suppliedRoot,
  children,
}: {
  title: string;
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
          <strong className="me-auto min-w-0 wrap-anywhere">{title}</strong>
          <DialogTrigger render={<Button type="button" variant="ghost" size="sm" className={action} />}>
            <Maximize aria-hidden />
            {m.subject_map_expand()}
          </DialogTrigger>
        </div>
        {expanded ? (
          <DialogContent className="max-h-[96dvh] max-w-[98dvw] gap-3 overflow-auto overscroll-contain rounded-xl p-4 sm:max-w-[96dvw]">
            <DialogTitle className="pe-10 wrap-anywhere">{title}</DialogTitle>
            {children(true)}
          </DialogContent>
        ) : (
          children(false)
        )}
      </Dialog>
    </div>
  );
}
