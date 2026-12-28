import { mapExtent, type MapMarker, type SubjectMap } from '@rezics/document';
import type { ExactRevisionIdentity } from '../exact-revision';
import { exactRevisionHref } from '../exact-revision-href';

export type MapSource = ExactRevisionIdentity & { occurrenceId: string };

// Coordinates are fractions of this sheet's drawing. A visit keeps no image or annotations.
export type MapViewport = { zoom: number; center: { x: number; y: number }; selected: string | null };

export type MapView = {
  layers: ReadonlySet<string>;
  selection: string | null;
  query: string;
  hide: boolean;
  notesOnly: boolean;
};

export function initialMapView(map: SubjectMap): MapView {
  return { layers: initialLayers(map), selection: null, query: '', hide: false, notesOnly: false };
}

// The canvas needs a check per marker, while two appearances of a shared goal count once.
export function mapChecks(
  markers: readonly MapMarker[],
  visited: ReadonlySet<string>,
  target: (key: string) => string = (key) => key,
  privateNotes?: ReadonlyMap<string, string>,
) {
  const checked = new Set<string>();
  const notes = new Map<string, string>();
  const goals = new Set<string>();
  const completed = new Set<string>();
  for (const marker of markers) {
    const id = target(marker.key);
    const note = privateNotes?.get(id);
    if (note) notes.set(marker.key, note);
    goals.add(id);
    if (visited.has(id)) {
      checked.add(marker.key);
      completed.add(id);
    }
  }
  return { checked, notes, count: completed.size, total: goals.size };
}

export function initialLayers(map: SubjectMap) {
  return new Set(map.layers.filter((layer) => !layer.spoiler).map((layer) => layer.key));
}

export function visibleMarkers(map: SubjectMap, layers: ReadonlySet<string>) {
  return map.markers.filter((marker) => layers.has(marker.layer));
}

export function toggleKey(keys: ReadonlySet<string>, key: string) {
  const next = new Set(keys);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

const fold = (value: string) => value.normalize('NFKC').toLowerCase();

export function searchMarkers(
  markers: MapMarker[],
  query: string,
  title: (id: string) => string | undefined,
  notes?: ReadonlyMap<string, string>,
  destination?: (marker: MapMarker) => string | undefined,
) {
  const match = fold(query.trim());
  if (!match) return markers;
  return markers.filter((marker) =>
    [
      marker.label,
      marker.note,
      marker.subjectId && title(marker.subjectId),
      notes?.get(marker.key),
      destination?.(marker),
    ].some((value) => value && fold(value).includes(match)),
  );
}

// A position is meaningful only within an exact immutable revision and block. No names enter the URL.
export function markerHref(source: MapSource, ordinal: number, locale: string) {
  const hash = new URLSearchParams({ map: source.occurrenceId, marker: String(ordinal) });
  return exactRevisionHref(source, locale) + '#' + hash.toString();
}

export function linkedMapView(source: MapSource, map: SubjectMap, hash: string): MapView | undefined {
  const params = new URLSearchParams(hash.slice(1));
  const ordinal = params.get('marker');
  if (params.get('map') !== source.occurrenceId || !ordinal || !/^[1-9][0-9]{0,2}$/.test(ordinal)) return;
  const item = map.markers[Number(ordinal) - 1];
  if (!item) return;
  return { ...initialMapView(map), selection: item.key };
}

// Keep a selected marker at its exact point. Group only disclosed hits whose touch
// targets would overlap at this zoom. The list keeps the author's order.
export function markerGroups(markers: readonly MapMarker[], selected: string | null, width: number, height: number) {
  const groups: MapMarker[][] = [];
  const active = markers.find((item) => item.key === selected);
  if (active) groups.push([active]);
  for (const marker of markers) {
    if (marker === active) continue;
    const point = marker.points[0]!;
    const cluster = groups.find((group) => {
      const anchor = group[0]!.points[0]!;
      return (
        Math.abs(anchor.x - point.x) * width < 44 * mapExtent && Math.abs(anchor.y - point.y) * height < 44 * mapExtent
      );
    });
    if (cluster) cluster.push(marker);
    else groups.push([marker]);
  }
  return groups;
}
