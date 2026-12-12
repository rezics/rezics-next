import type { MapMarker, SubjectMap } from '@rezics/document';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Check, EyeOff, Maximize, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { browserSessionOwner, cachedBrowserSession } from '../../reader/lifetime/index';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { CopyDiscussionLink } from '../copy-discussion-link';
import { MapCanvas, MapSymbol } from './map-canvas';
import {
  initialLayers,
  markerHref,
  markerTarget,
  progressKey,
  readProgress,
  searchMarkers,
  toggleKey,
  writeProgress,
  type MapSource,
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
  const [expanded, expand] = useState(false);
  const height = useRef<number>(0);
  const [layers, show] = useState(() => initialLayers(map));
  const [selection, select] = useState<string | null>(null);
  const [query, search] = useState('');
  const [hide, hideVisited] = useState(false);
  const { visited, saved, toggle } = useProgress(map, storageKey);
  const allowed = map.markers.filter((marker) => layers.has(marker.layer));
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
  const completed = allowed.filter((marker) => visited.has(marker.key)).length;
  const target = map.markers.find((marker) => marker.key === selection);
  const concealed = target && !layers.has(target.layer) ? layerIndex.get(target.layer) : undefined;
  const list = useRef<HTMLDivElement>(null);

  function reset() {
    show(initialLayers(map));
    select(null);
    search('');
    hideVisited(false);
  }

  useEffect(() => {
    if (!immutable || !source) return;
    const follow = () => {
      const item = markerTarget(source, map, window.location.hash);
      if (!item) return;
      search('');
      hideVisited(false);
      show(initialLayers(map));
      select(item.key);
      root.current?.scrollIntoView?.({ block: 'center' });
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [immutable, source?.occurrenceId, map]);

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
            onClick={() => {
              show(toggleKey(layers, layer.key));
              if (active && target?.layer === layer.key) select(null);
            }}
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
      {!editing ? (
        <label className="flex min-h-9 cursor-pointer items-center gap-2">
          <NativeCheckbox
            checked={visited.has(selected.key)}
            onChange={() => {
              toggle(selected.key);
              if (hide) select(null);
            }}
          />
          {m.subject_map_visited()}
        </label>
      ) : null}
    </div>
  ) : concealed?.spoiler ? (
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
          onChange={(event) => {
            search(event.target.value);
            select(null);
          }}
        />
      </label>
      {editing ? null : (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>
            {m.subject_map_progress({ count: completed, total: allowed.length })} ·{' '}
            {saved ? m.subject_map_device() : m.subject_map_visit()}
          </span>
          <label className="flex cursor-pointer items-center gap-2 min-h-8">
            <NativeCheckbox
              checked={hide}
              onChange={() => {
                hideVisited(!hide);
                if (selected && visited.has(selected.key)) select(null);
              }}
            />
            {m.subject_map_hide_visited()}
          </label>
        </div>
      )}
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
  const content = (
    <div className="min-w-0 space-y-2 text-sm leading-snug">
      {filters}
      <div className={expanded ? 'grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]' : 'space-y-1'}>
        <MapCanvas
          map={{ ...map, markers: results }}
          selected={selected?.key ?? null}
          onSelect={select}
          label={label}
          visited={visited}
          expanded={expanded}
        />
        {index}
      </div>
    </div>
  );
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
          <strong className="me-auto min-w-0 wrap-anywhere">{map.title}</strong>
          <DialogTrigger render={<Button type="button" variant="ghost" size="sm" className={action} />}>
            <Maximize aria-hidden />
            {m.subject_map_expand()}
          </DialogTrigger>
        </div>
        {expanded ? (
          <DialogContent className="max-h-[96dvh] max-w-[98dvw] gap-3 overflow-auto overscroll-contain rounded-xl p-4 sm:max-w-[96dvw]">
            <DialogTitle className="pe-10 wrap-anywhere">{map.title}</DialogTitle>
            {content}
          </DialogContent>
        ) : (
          content
        )}
      </Dialog>
    </div>
  );
}
