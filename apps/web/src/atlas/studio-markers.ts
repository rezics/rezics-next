import type { MapMarker, SubjectMap } from '@rezics/document';
import type { AtlasSheet } from '@rezics/document/atlas';
import type { Option } from './studio-fields';
import { m } from '../paraglide/messages.js';
import { usePreviews } from '../threads/subject-boards/preview-scope';

// An unresolved event still owns its marker key. Never substitute a nearby or similarly named pin.
export function unavailableMarker(key: string) {
  return m.atlas_studio_hidden() + ' · ' + key;
}

export function markerOptions(markers: Option[], key: string | undefined) {
  return key && !markers.some(({ value }) => value === key)
    ? [{ value: key, label: unavailableMarker(key) }, ...markers]
    : markers;
}

export function useMarkerChoices(sheet: AtlasSheet, map: SubjectMap | undefined, revealed: boolean, only?: string) {
  const layers = new Map(map?.layers.map((layer) => [layer.key, layer]));
  const positions = new Map<string, number>();
  const markers =
    map?.markers.filter((marker, i) => {
      if (only !== undefined && marker.key !== only) return false;
      const layer = layers.get(marker.layer);
      if (!layer || (!revealed && layer.spoiler)) return false;
      // Use the original Post position even when a hidden marker comes before this one.
      positions.set(marker.key, i + 1);
      return true;
    }) ?? [];
  const records = usePreviews(
    markers.flatMap((marker) => (marker.subjectId && !marker.label?.trim() ? [marker.subjectId] : [])),
  );
  const title = (marker: MapMarker) =>
    marker.label?.trim() ||
    records.get(marker.subjectId)?.title ||
    (marker.subjectId && records.get(marker.subjectId) === undefined
      ? m.candidate_loading()
      : m.footprint_unknown_subject());
  const bound = new Set(sheet.bindings.map((binding) => binding.marker));
  const label = (marker: MapMarker) =>
    String(positions.get(marker.key)) +
    '. ' +
    title(marker) +
    ' · ' +
    layers.get(marker.layer)?.label +
    (bound.has(marker.key) ? ' ✓' : '');
  const choices = markers.map((marker) => ({
    value: marker.key,
    label: label(marker),
  }));
  return { markers, choices, records, label };
}
