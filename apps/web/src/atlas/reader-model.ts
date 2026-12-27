import type { SubjectMap } from '@rezics/document';
import {
  atlasTarget,
  compareAtlasEvents,
  type AtlasDefinition,
  type AtlasEvent,
  type AtlasReference,
  type AtlasSheet,
  type AtlasWindow,
} from '@rezics/document/atlas';
import type { MapViewport } from '../threads/subject-boards/map-canvas';
import { initialLayers, visibleMarkers, type MapView } from '../threads/subject-boards/map-reading';

export type ReadingContext = {
  chapter?: number | undefined;
  choices?: ReadonlySet<string> | undefined;
  revealed: ReadonlySet<AtlasWindow>;
};

type Time = { at: number; branch: string | undefined };
export type Visit = Time &
  Omit<MapView, 'layers'> & {
    step: number;
    enteredVia?: string | undefined;
    fromPlaceEvent?: string;
    sheet: string;
    event: string | undefined;
    // The address is a request. Only a reader action can turn on a native spoiler layer.
    requestedLayers: readonly string[] | undefined;
    layers: MapView['layers'] | null;
    position: { current: MapViewport | null };
  };

export function inWindow(item: AtlasWindow, time: Time) {
  return (
    (item.from === undefined || time.at >= item.from) &&
    (item.until === undefined || time.at <= item.until) &&
    (item.branch === undefined || time.branch === item.branch)
  );
}

export function disclosed(item: AtlasWindow, context: ReadingContext) {
  return (
    context.revealed.has(item) ||
    (!item.spoiler &&
      (item.chapter === undefined || (context.chapter !== undefined && context.chapter >= item.chapter)) &&
      (item.choice === undefined || !!context.choices?.has(item.choice)))
  );
}

export function sheetPath(sheets: ReadonlyMap<string, AtlasSheet>, key: string) {
  const path: AtlasSheet[] = [];
  let sheet = sheets.get(key);
  while (sheet && !path.includes(sheet)) {
    path.unshift(sheet);
    sheet = sheet.parent ? sheets.get(sheet.parent) : undefined;
  }
  return path;
}

export function onTimeline(path: readonly AtlasSheet[], time: Time) {
  return path.length > 0 && path.every((part) => inWindow(part, time));
}

export function visitSheet(time: Time, sheet: string, event?: AtlasEvent): Visit {
  return {
    step: 0,
    at: event?.at ?? time.at,
    branch: time.branch,
    sheet,
    event: event?.key,
    selection: event?.marker ?? null,
    requestedLayers: undefined,
    layers: null,
    hide: false,
    notesOnly: false,
    query: '',
    position: { current: null },
  };
}

export function firstVisit(definition: AtlasDefinition, view?: AtlasReference): Visit {
  const { start, end, initial, branches, sheets } = definition;
  const time = {
    at: view?.at !== undefined && view.at >= start && view.at <= end ? view.at : initial,
    branch: view?.branch && branches.includes(view.branch) ? view.branch : branches[0],
  };
  // A stale branch or date must never redirect an old marker to the default story.
  if ((view?.at !== undefined && time.at !== view.at) || (view?.branch !== undefined && time.branch !== view.branch))
    return visitSheet(time, '');
  const index = new Map(sheets.map((item) => [item.key, item]));
  const sheet = view?.sheet ?? (sheets.find((item) => onTimeline(sheetPath(index, item.key), time)) ?? sheets[0]!).key;
  return {
    ...visitSheet(time, sheet),
    requestedLayers: view?.layers,
    selection: view?.marker ?? null,
  };
}

// The drawing, Subject data and private notes stay out of the navigation history.
export function follow(trail: Visit[], next: Visit) {
  return [...trail.slice(-63), { ...next, step: trail.at(-1)!.step + 1 }];
}

export function eventVisit(visit: Visit, event: AtlasEvent) {
  const next = visitSheet(visit, event.sheet, event);
  if (event.sheet === visit.sheet) {
    next.layers = visit.layers;
    next.requestedLayers = visit.requestedLayers;
  }
  return next;
}

export function ascend(trail: Visit[], key: string) {
  const index = trail.findLastIndex((item) => item.sheet === key);
  return index < 0 ? follow(trail, visitSheet(trail.at(-1)!, key)) : trail.slice(0, index + 1);
}

export function mapView(visit: Visit, map: SubjectMap): MapView {
  const { selection, query, hide, notesOnly, requestedLayers } = visit;
  const layers = visit.layers ?? initialLayers(map);
  return {
    selection,
    query,
    hide,
    notesOnly,
    layers: !visit.layers && requestedLayers ? new Set(requestedLayers.filter((key) => layers.has(key))) : layers,
  };
}

export function viewReference(id: string, revision: number, visit: Visit, map: SubjectMap): AtlasReference {
  const { selection, layers } = mapView(visit, map);
  const visible = map.layers.filter((layer) => !layer.spoiler && layers.has(layer.key));
  const selected = map.markers.find((item) => item.key === selection && layers.has(item.layer));
  return {
    id,
    revision,
    sheet: visit.sheet,
    at: visit.at,
    ...(visit.branch ? { branch: visit.branch } : {}),
    ...(visible.length === initialLayers(map).size ? {} : { layers: visible.map((layer) => layer.key) }),
    ...(selected ? { marker: selected.key } : {}),
  };
}

/** Only a pinned place with an explicit date opens partway through the timeline. */
export function sharedDate(definition: AtlasDefinition, view?: AtlasReference) {
  if (!view?.revision || !view.sheet || view.at === undefined) return;
  if (view.at >= definition.start && view.at <= definition.end) return view.at;
}

// A timeline entry and its destination drawing have independent disclosure rules.
export type TimelineBlock =
  | { kind: 'limit'; through: number | undefined }
  | { kind: 'window' | 'reveal'; item: AtlasWindow; owner: 'event' | 'sheet' | 'marker' };

export function atlasIndex(definition: AtlasDefinition, time: Time, context: ReadingContext, through?: number) {
  const sheets = new Map(definition.sheets.map((sheet) => [sheet.key, sheet]));
  const paths = new Map(definition.sheets.map((sheet) => [sheet.key, sheetPath(sheets, sheet.key)]));
  const gates = new Map(
    definition.sheets.map((sheet) => [sheet.key, paths.get(sheet.key)!.find((part) => !disclosed(part, context))]),
  );
  const available = definition.sheets.filter((sheet) => onTimeline(paths.get(sheet.key)!, time));
  const visible = available.filter((sheet) => !gates.get(sheet.key));
  function target(sheet: string, marker: string) {
    return atlasTarget(
      sheet,
      marker,
      sheets.get(sheet)?.bindings.find((item) => item.marker === marker),
    );
  }
  function sheetBlock(key: string, then: Time = time): TimelineBlock | undefined {
    const gate = gates.get(key);
    if (gate) return { kind: 'reveal', owner: 'sheet', item: gate };
    const outside = paths.get(key)?.find((part) => !inWindow(part, then));
    if (outside) return { kind: 'window', owner: 'sheet', item: outside };
  }
  function markerBlock(sheet: AtlasSheet, marker: string, then: Time = time): TimelineBlock | undefined {
    const binding = sheet.bindings.find((item) => item.marker === marker);
    if (binding && !inWindow(binding, then)) return { kind: 'window', owner: 'marker', item: binding };
    if (binding && !disclosed(binding, context)) return { kind: 'reveal', owner: 'marker', item: binding };
  }
  // Test the display period now and the destination at the event's effective date.
  function blocked(event: AtlasEvent): TimelineBlock | undefined {
    if (through !== undefined && (event.at === null || event.at > through))
      return { kind: 'limit', through: event.at === null ? undefined : through };
    if (!inWindow(event, time)) return { kind: 'window', owner: 'event', item: event };
    const sheet = sheets.get(event.sheet);
    if (!sheet) return { kind: 'window', owner: 'sheet', item: event };
    const then = { at: event.at ?? time.at, branch: time.branch };
    const block = sheetBlock(sheet.key, then) ?? (event.marker ? markerBlock(sheet, event.marker, then) : undefined);
    if (block) return block;
    if (!disclosed(event, context)) return { kind: 'reveal', owner: 'event', item: event };
  }
  const readable: AtlasEvent[] = [];
  const concealed: AtlasEvent[] = [];
  for (const event of definition.events) {
    const reason = blocked(event);
    if (!reason) readable.push(event);
    else if (reason.kind === 'reveal' && reason.owner === 'event') concealed.push(event);
  }
  readable.sort(compareAtlasEvents);
  // Only authored location IDs join two markers. Keep locked events out of place histories entirely.
  return {
    through,
    sheets,
    paths,
    gates,
    available,
    visible,
    blocked,
    sheetBlock,
    markerBlock,
    target,
    events: readable,
    byPlace: Map.groupBy(
      readable.filter((event) => event.marker),
      (event) => target(event.sheet, event.marker!),
    ),
    concealed: concealed.sort(compareAtlasEvents),
  };
}

export function sheetMap(sheet: AtlasSheet, map: SubjectMap, visit: Visit, context: ReadingContext) {
  const bindings = new Map(sheet.bindings.map((item) => [item.marker, item]));
  const view = mapView(visit, map);
  const markers = map.markers.filter((marker) => {
    const item = bindings.get(marker.key);
    return !item || (inWindow(item, visit) && disclosed(item, context));
  });
  const hidden = map.markers.flatMap((marker) => {
    const item = bindings.get(marker.key);
    return item && view.layers.has(marker.layer) && inWindow(item, visit) && !disclosed(item, context) ? [item] : [];
  });
  const selected = markers.find((marker) => marker.key === view.selection);
  const closed =
    selected && !view.layers.has(selected.layer) ? map.layers.find((layer) => layer.key === selected.layer) : undefined;
  const pending = view.selection ? bindings.get(view.selection) : undefined;
  const prompt =
    pending &&
    inWindow(pending, visit) &&
    !disclosed(pending, context) &&
    map.markers.some((marker) => marker.key === pending.marker)
      ? pending
      : undefined;
  return {
    map: { ...map, markers },
    view,
    bindings,
    hidden: hidden.filter((item) => item !== prompt),
    closed,
    prompt,
    missing: !!view.selection && !selected,
  };
}

/** Reconstruct the opening labels without a sender's reveals, chapter, choices or playthrough. */
export function sharedPlace(definition: AtlasDefinition, view: AtlasReference, map: SubjectMap) {
  const visit = firstVisit(definition, view);
  const context: ReadingContext = { revealed: new Set() };
  const index = atlasIndex(definition, visit, context, sharedDate(definition, view));
  const sheet = index.visible.find((item) => item.key === visit.sheet);
  if (!sheet) return {};
  const drawing = sheetMap(sheet, map, visit, context);
  const marker = visibleMarkers(drawing.map, drawing.view.layers).find((item) => item.key === visit.selection);
  return { sheet, marker };
}

/** A manual reveal in the map does not count as a choice on the current path. */
export function passageClues(drawing: ReturnType<typeof sheetMap>, choices: ReadingContext['choices']) {
  if (!choices?.size) return [];
  return visibleMarkers(drawing.map, drawing.view.layers)
    .filter((marker) => {
      const choice = drawing.bindings.get(marker.key)?.choice;
      return marker.label?.trim() && choice && choices.has(choice);
    })
    .slice(0, 2);
}
