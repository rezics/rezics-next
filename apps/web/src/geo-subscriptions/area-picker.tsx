import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import {
  geoQueryLimit,
  pointForDirections,
  queryForSearch,
  type GeoPoint,
  type GeoReaderPort,
} from '../features/geography/model';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';

export type AreaQuery = GeoReaderPort['query'];

export type AreaMatch = { id: string; title: string; boundary: boolean; center: GeoPoint | undefined };
type AreaOption = EntityPickerSubject & AreaMatch;

async function findAreas(query: AreaQuery, text: string, signal: AbortSignal): Promise<AreaOption[]> {
  // A general search page can be filled entirely by venues. Ask for both administrative layers directly.
  if (text.length > geoQueryLimit) return [];
  const pages = await Promise.all(
    (['cities', 'areas'] as const).map((layer) => query(queryForSearch({ q: text, layer }), signal)),
  );
  const rows = pages.flatMap((page) => {
    if (page.state !== 'ready') throw new Error('Area search unavailable');
    return page.data.items.filter(
      (row) => (row.kind === 'cities' || row.kind === 'areas') && (row.areaBoundary || row.geometry.type === 'Point'),
    );
  });
  const ids = rows.map((row) => row.subjectId);
  return rows.map(({ subjectId, label, areaBoundary, geometry }) => ({
    boundary: !!areaBoundary,
    center: pointForDirections(geometry),
    id: subjectId,
    title: label,
    types: [],
    typeLabel: [
      areaBoundary ? m.geography_areas() : m.geo_subscription_fixed_radius(),
      shortenIdentifier(subjectId, ids),
    ].join(' · '),
    cover: null,
  }));
}

export function AreaPicker({
  query,
  disabled,
  onSelect,
}: {
  query: AreaQuery;
  disabled: boolean;
  onSelect: (area: AreaMatch) => void;
}) {
  return (
    <EntityPicker
      label={m.geography_areas()}
      placeholder={m.geography_search_label()}
      src={coverSrc}
      disabled={disabled}
      search={(text, signal) => findAreas(query, text, signal)}
      onValueChange={([area]) => {
        if (area && 'boundary' in area) onSelect(area as AreaOption);
      }}
    />
  );
}

type PointChoice = EntityPickerSubject & { center: GeoPoint };

async function findPoints(query: AreaQuery, text: string, signal: AbortSignal): Promise<PointChoice[]> {
  if (text.length > geoQueryLimit) return [];
  const page = await query(queryForSearch({ q: text }), signal);
  if (page.state !== 'ready') throw new Error('Place search unavailable');
  return page.data.items.flatMap((row) => {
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
      label={m.geography_search_label()}
      placeholder={m.geography_search_label()}
      src={coverSrc}
      disabled={disabled}
      search={(text, signal) => findPoints(query, text, signal)}
      onValueChange={([choice]) => {
        if (choice && 'center' in choice) onSelect(choice as PointChoice);
      }}
    />
  );
}
