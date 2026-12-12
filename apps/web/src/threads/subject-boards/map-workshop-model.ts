import {
  mapExtent,
  mapLayerLimit,
  mapMarkerLimit,
  mapPointLimit,
  mapVertexLimit,
  type MapLayer,
  type MapMarker,
  type MapPoint,
  type SubjectMap,
} from '@rezics/document';

export type MapDraft = {
  map: SubjectMap;
  layer: string;
  selected: string | null;
  /** A click appends to an active drawing or replaces one explicitly chosen vertex. */
  placement: 'append' | number | null;
};

export function openMap(map: SubjectMap): MapDraft {
  return { map, layer: map.layers[0]!.key, selected: null, placement: null };
}

export function selectMarker(draft: MapDraft, marker?: MapMarker): MapDraft {
  return {
    ...draft,
    layer: marker?.layer ?? draft.layer,
    selected: marker?.key ?? null,
    placement: marker && !marker.points.length ? 'append' : null,
  };
}

export function editMarker(draft: MapDraft, next: MapMarker): MapDraft {
  const { map } = draft;
  return {
    ...draft,
    layer: next.layer,
    map: { ...map, markers: map.markers.map((marker) => (marker.key === next.key ? next : marker)) },
  };
}

export function remainingPoints(map: SubjectMap) {
  return mapPointLimit - map.markers.reduce((total, marker) => total + marker.points.length, 0);
}

export function addMarker(draft: MapDraft, shape: MapMarker['shape'], point?: MapPoint): MapDraft {
  const { map, layer } = draft;
  if (map.markers.length >= mapMarkerLimit || remainingPoints(map) < { point: 1, path: 2, area: 3 }[shape])
    return draft;
  const next = { key: crypto.randomUUID(), layer, shape, points: point ? [point] : [] };
  return {
    map: { ...map, markers: [...map.markers, next] },
    layer,
    selected: next.key,
    placement: point && shape === 'point' ? null : 'append',
  };
}

export function canAppend(map: SubjectMap, marker: MapMarker) {
  return marker.points.length < (marker.shape === 'point' ? 1 : mapVertexLimit) && remainingPoints(map) > 0;
}

export function placePoint(draft: MapDraft, point: MapPoint): MapDraft {
  const { map, placement } = draft;
  if (!draft.selected) return addMarker(draft, 'point', point);
  const marker = map.markers.find((item) => item.key === draft.selected);
  if (!marker || placement === null) return draft;
  if (placement === 'append' ? !canAppend(map, marker) : !marker.points[placement]) return draft;
  const points = [...marker.points];
  points[placement === 'append' ? points.length : placement] = point;
  const changed = { ...marker, points };
  const next = editMarker(draft, changed);
  return { ...next, placement: placement === 'append' && canAppend(next.map, changed) ? 'append' : null };
}

/** Start keyboard placements near the centre. Subsequent positions can be edited on either axis. */
export function nextPoint(marker: MapMarker): MapPoint {
  const middle = mapExtent / 2;
  for (let i = 0; ; i++) {
    const x = middle + (i % 8) * 200;
    const y = middle + Math.floor((i + 1) / 2) * 100;
    if (!marker.points.some((p) => p.x === x && p.y === y)) return { x, y };
  }
}

export function addLayer(draft: MapDraft, label: string): MapDraft {
  const { map } = draft;
  if (map.layers.length >= mapLayerLimit) return draft;
  const palette = ['#0d9488', '#7c3aed', '#c2410c', '#0369a1', '#be123c'];
  const layer: MapLayer = {
    key: crypto.randomUUID(),
    label,
    color: palette[map.layers.length % palette.length]!,
    icon: 'pin',
    spoiler: false,
  };
  return { ...openMap({ ...map, layers: [...map.layers, layer] }), layer: layer.key };
}

export function removeLayer(draft: MapDraft): MapDraft {
  const { map, layer } = draft;
  if (map.layers.length === 1 || map.markers.some((item) => item.layer === layer)) return draft;
  return openMap({ ...map, layers: map.layers.filter((item) => item.key !== layer) });
}

export type MapHistory = {
  current: MapDraft;
  undo: MapDraft[];
  redo: MapDraft[];
  field?: string | undefined;
};

/** Keep navigation out of history. Group consecutive keystrokes in the same field into one step. */
export function updateDraft(history: MapHistory, next: MapDraft, field?: string): MapHistory {
  if (next.map === history.current.map) return { ...history, current: next, field: undefined };
  const undo = field && history.field === field ? history.undo : [...history.undo.slice(-49), history.current];
  return { current: next, undo, redo: [], field };
}

export function stepDraft(history: MapHistory, direction: 'undo' | 'redo'): MapHistory {
  const source = history[direction];
  const current = source.at(-1);
  if (!current) return history;
  const target = direction === 'undo' ? 'redo' : 'undo';
  return {
    ...history,
    current,
    [direction]: source.slice(0, -1),
    [target]: [...history[target], history.current],
    field: undefined,
  };
}
