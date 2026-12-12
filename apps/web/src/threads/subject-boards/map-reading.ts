import type { MapMarker, SubjectMap } from '@rezics/document';
import type { ExactRevisionIdentity } from '../exact-revision';
import { exactRevisionHref } from '../exact-revision-href';

export type MapSource = ExactRevisionIdentity & { occurrenceId: string };

export function initialLayers(map: SubjectMap) {
  return new Set(map.layers.filter((layer) => !layer.spoiler).map((layer) => layer.key));
}

export function toggleKey(keys: ReadonlySet<string>, key: string) {
  const next = new Set(keys);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

const fold = (value: string) => value.normalize('NFKC').toLowerCase();

export function searchMarkers(markers: MapMarker[], query: string, title: (id: string) => string | undefined) {
  const match = fold(query.trim());
  if (!match) return markers;
  return markers.filter((marker) =>
    [marker.label, marker.note, marker.subjectId && title(marker.subjectId)].some(
      (value) => value && fold(value).includes(match),
    ),
  );
}

// A position is meaningful only within an exact immutable revision and block. No names enter the URL.
export function markerHref(source: MapSource, ordinal: number, locale: string) {
  const hash = new URLSearchParams({ map: source.occurrenceId, marker: String(ordinal) });
  return exactRevisionHref(source, locale) + '#' + hash.toString();
}

export function markerTarget(source: MapSource, map: SubjectMap, hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  const ordinal = params.get('marker');
  if (params.get('map') !== source.occurrenceId || !ordinal || !/^[1-9][0-9]{0,2}$/.test(ordinal)) return;
  return map.markers[Number(ordinal) - 1];
}

export function progressKey(source: MapSource, account: string) {
  return 'rezics:map:' + JSON.stringify([account, source.postId, source.revisionId, source.occurrenceId]);
}

// Keep only completion bits, never authored labels, annotations, Subject IDs or media in browser storage.
export function readProgress(map: SubjectMap, bits: string | null) {
  const visited = new Set<string>();
  if (bits?.length === map.markers.length && /^[01]+$/.test(bits)) {
    map.markers.forEach((marker, index) => {
      if (bits[index] === '1') visited.add(marker.key);
    });
  }
  return visited;
}

export function writeProgress(map: SubjectMap, visited: ReadonlySet<string>) {
  return map.markers.map((marker) => (visited.has(marker.key) ? '1' : '0')).join('');
}
