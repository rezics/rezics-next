import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { geoQueryLimit, queryForSearch, type GeoReaderPort } from '../features/geography/model';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';

export type AreaQuery = GeoReaderPort['query'];

async function findAreas(query: AreaQuery, text: string, signal: AbortSignal): Promise<EntityPickerSubject[]> {
  // A general search page can be filled entirely by venues. Ask for the two eligible layers directly.
  if (text.length > geoQueryLimit) return [];
  const pages = await Promise.all(
    (['cities', 'areas'] as const).map((layer) => query(queryForSearch({ q: text, layer }), signal)),
  );
  const rows = pages.flatMap((page) => {
    if (page.state !== 'ready') throw new Error('Area search unavailable');
    return page.data.items.filter((row) => row.kind === 'cities' || row.kind === 'areas');
  });
  const ids = rows.map((row) => row.subjectId);
  return rows.map(({ subjectId, label, kind }) => ({
    id: subjectId,
    title: label,
    types: [],
    typeLabel: [kind === 'cities' ? m.geography_cities() : m.geography_areas(), shortenIdentifier(subjectId, ids)].join(
      ' · ',
    ),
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
  onSelect: (area: EntityPickerSubject) => void;
}) {
  return (
    <EntityPicker
      label={m.geography_areas()}
      placeholder={m.geography_search_label()}
      src={coverSrc}
      disabled={disabled}
      search={(text, signal) => findAreas(query, text, signal)}
      onValueChange={([area]) => {
        if (area) onSelect(area);
      }}
    />
  );
}
