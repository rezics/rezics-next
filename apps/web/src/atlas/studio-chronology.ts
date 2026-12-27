import { atlasPeriod, atlasTarget, compareAtlasEvents, type AtlasDefinition } from '@rezics/document/atlas';

// Number within the editor's sheet before subject, search or page filters remove siblings.
export function studioEvents(events: AtlasDefinition['events']) {
  const counts = new Map<string, number>();
  return events.toSorted(compareAtlasEvents).map((event) => {
    const number = (counts.get(event.sheet) ?? 0) + 1;
    counts.set(event.sheet, number);
    return { event, number };
  });
}

// Work from the same checked snapshot as Preview. A display window never supplies a missing date.
export function subjectChronology(definition: AtlasDefinition, subjectId: string) {
  const sheets = new Map(definition.sheets.map((sheet) => [sheet.key, sheet]));
  const rows = studioEvents(definition.events)
    .filter(({ event }) => event.subjectId === subjectId)
    .map(({ event, number }) => {
      const sheet = sheets.get(event.sheet)!;
      const period = atlasPeriod(sheets, sheet, event.marker)!;
      const binding = sheet.bindings.find((item) => item.marker === event.marker);
      return {
        event,
        number,
        branch: event.branch ?? period.branch,
        from: Math.max(period.from, event.from ?? definition.start),
        until: Math.min(period.until, event.until ?? definition.end),
        place: event.marker ? atlasTarget(sheet.key, event.marker, binding) : undefined,
      };
    });
  const dates = Map.groupBy(rows, (row) => row.event.at);
  return rows.map((row) => {
    const { event, place, branch } = row;
    const peers = () =>
      event.at !== null && place
        ? dates
            .get(event.at)!
            .filter(
              (other) => other.place && other.place !== place && (!branch || !other.branch || branch === other.branch),
            )
        : [];
    // Keep only the count. Expand a comparison on demand even when it crosses a page boundary.
    return { ...row, matches: peers().length, peers };
  });
}
