import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { classifySubjectInput } from '../subject/pasted-reference';
import {
  geoQueryLimit,
  pointForDirections,
  queryForSearch,
  type GeoPoint,
  type GeoReaderPort,
} from '../features/geography/model';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export type AreaLookup = (id: string, signal: AbortSignal) => Promise<AreaMatch | undefined>;
export type AreaQuery = GeoReaderPort['query'];

export type AreaMatch = { id: string; title: string; boundary: boolean; center: GeoPoint | undefined };
export type AreaOption = EntityPickerSubject & AreaMatch;
const layers = ['cities', 'areas'] as const;
const empty = { items: [], next: null };

function areaOption(match: AreaMatch): AreaOption {
  return {
    ...match,
    title: match.title || shortenIdentifier(match.id),
    types: [],
    typeLabel: match.boundary ? m.geography_areas() : m.geo_subscription_fixed_radius(),
    cover: null,
  };
}

async function findAreas(query: AreaQuery, lookup: AreaLookup, text: string, signal: AbortSignal, cursor?: string) {
  const address = classifySubjectInput(text, location.origin);
  if (address.kind === 'invalid') return empty;
  if (address.kind === 'exact') {
    const area = await lookup(address.subjectId, signal);
    return area && (area.boundary || area.center) ? { items: [areaOption(area)], next: null } : empty;
  }
  // A general search page can be filled entirely by venues. Ask for both administrative layers directly.
  if (text.length > geoQueryLimit) return empty;
  // This pair is local to the open picker. A finished layer must never restart as its neighbor advances.
  const positions: (string | null)[] = cursor ? JSON.parse(cursor) : [];
  const pages = await Promise.all(
    layers.map(async (layer, index) => {
      const position = positions[index];
      if (position === null) return empty;
      const page = await query(queryForSearch({ q: text, layer, ...(position && { cursor: position }) }), signal);
      if (page.state !== 'ready' || page.data.next === position) throw new Error('Area search unavailable');
      return page.data;
    }),
  );
  const next = pages.map((page) => page.next);
  const rows = pages.flatMap((page) =>
    page.items.filter(
      (row) => (row.kind === 'cities' || row.kind === 'areas') && (row.areaBoundary || row.geometry.type === 'Point'),
    ),
  );
  const items = rows.map(({ subjectId, label, areaBoundary, geometry }) =>
    areaOption({
      boundary: !!areaBoundary,
      center: pointForDirections(geometry),
      id: subjectId,
      title: label,
    }),
  );
  return { items, next: next.some(Boolean) ? JSON.stringify(next) : null };
}

export function AreaPicker({
  query,
  lookup,
  disabled,
  onSelect,
}: {
  query: AreaQuery;
  lookup: AreaLookup;
  disabled: boolean;
  onSelect: (area: AreaOption) => void;
}) {
  return (
    <EntityPicker
      key={getLocale()}
      label={m.geography_areas()}
      placeholder={m.geo_subscription_area_search()}
      src={coverSrc}
      disabled={disabled}
      search={{ page: (text, signal, cursor) => findAreas(query, lookup, text, signal, cursor) }}
      onValueChange={([area]) => {
        if (area && 'boundary' in area) onSelect(area as AreaOption);
      }}
    />
  );
}

type PointChoice = EntityPickerSubject & { center: GeoPoint };

async function findPoints(query: AreaQuery, text: string, signal: AbortSignal, cursor?: string) {
  if (text.length > geoQueryLimit) return empty;
  const page = await query(queryForSearch({ q: text, ...(cursor && { cursor }) }), signal);
  if (page.state !== 'ready') throw new Error('Place search unavailable');
  const items: PointChoice[] = page.data.items.flatMap((row) => {
    const center = pointForDirections(row.geometry);
    if (!center) return [];
    return [
      {
        id: row.subjectId,
        title: row.label,
        types: [],
        typeLabel: [center[1], center[0]].join(', '),
        cover: null,
        center,
      },
    ];
  });
  return { items, next: page.data.next };
}

export function CenterPicker({
  query,
  disabled,
  onSelect,
}: {
  query: AreaQuery;
  disabled: boolean;
  onSelect: (choice: PointChoice) => void;
}) {
  return (
    <EntityPicker
      key={getLocale()}
      label={m.geography_search_label()}
      placeholder={m.geography_search_label()}
      src={coverSrc}
      disabled={disabled}
      search={{ page: (text, signal, cursor) => findPoints(query, text, signal, cursor) }}
      onValueChange={([choice]) => {
        if (choice && 'center' in choice) onSelect(choice as PointChoice);
      }}
    />
  );
}
