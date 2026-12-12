import type { SubjectMap } from '@rezics/document';
import {
  atlasDefinition,
  isAtlasReference,
  type AtlasDetail,
  type AtlasReference,
  type AtlasSelection,
  type AtlasWindow,
} from '@rezics/document/atlas';
import { firstVisit, inWindow, onTimeline, sheetPath } from './reader-model';
import { initialLayers } from '../threads/subject-boards/map-reading';

export function atlasBlock(node: { type: string; attrs?: Readonly<Record<string, unknown>> }): AtlasReference | null {
  const attrs = node.attrs;
  return node.type === 'extensionBlock' &&
    attrs?.definition === atlasDefinition &&
    attrs.version === '1' &&
    isAtlasReference(attrs.payload)
    ? attrs.payload
    : null;
}

/** The author may have a newer private draft. Always ask for the public or Realm release. */
export function releaseQuery({ id, revision }: AtlasSelection) {
  return { id, ...(revision === undefined ? {} : { revision }), published: true };
}

export function matchesRelease(selection: AtlasSelection, detail: AtlasDetail) {
  return (
    detail.id === selection.id &&
    !detail.retired &&
    detail.visibility !== 'private' &&
    detail.published !== null &&
    detail.revision === (selection.revision ?? detail.published)
  );
}

export function concealed(window: AtlasWindow) {
  return !!(window.spoiler || window.chapter || window.choice);
}

export function openView(view: AtlasReference) {
  return {
    sheet: view.sheet ?? '',
    at: view.at?.toString() ?? '',
    branch: view.branch ?? '',
    marker: view.marker ?? '',
    layers: view.layers,
    note: view.note ?? '',
  };
}

export type ViewDraft = ReturnType<typeof openView>;

export function startView({ id, definition }: AtlasDetail, draft: ViewDraft) {
  const { at, branch, sheet } = draft;
  return firstVisit(definition, {
    id,
    ...(at === '' ? {} : { at: Number(at) }),
    ...(branch ? { branch } : {}),
    ...(sheet ? { sheet } : {}),
  });
}

export function toggleLayer(draft: ViewDraft, map: SubjectMap, key: string): ViewDraft {
  const available = initialLayers(map);
  const selected = new Set(draft.layers ?? available);
  if (selected.has(key)) selected.delete(key);
  else selected.add(key);
  const marker = map.markers.find((item) => item.key === draft.marker);
  return {
    ...draft,
    layers:
      selected.size === available.size && [...available].every((key) => selected.has(key)) ? undefined : [...selected],
    marker: marker && selected.has(marker.layer) ? marker.key : '',
  };
}

/** Copy only selected keys and the writer's own text. Nothing fetched goes into the Post fallback. */
export function makeReference(
  atlas: AtlasDetail,
  draft: ViewDraft,
  follow: boolean,
  map: SubjectMap | undefined,
): AtlasReference | null {
  const { definition } = atlas;
  const { sheet, branch, marker, layers, note } = draft;
  const at = draft.at === '' ? undefined : Number(draft.at);
  if (at !== undefined && (!Number.isInteger(at) || at < definition.start || at > definition.end)) return null;
  if (branch && !definition.branches.includes(branch)) return null;
  const visit = startView(atlas, draft);
  const sheets = new Map(definition.sheets.map((item) => [item.key, item]));
  const selected = sheets.get(visit.sheet);
  if (!selected || !onTimeline(sheetPath(sheets, visit.sheet), visit)) return null;
  if (layers?.some((key) => !map?.layers.some((layer) => layer.key === key))) return null;
  if (marker) {
    const binding = selected.bindings.find((item) => item.marker === marker);
    if (binding && !inWindow(binding, visit)) return null;
    if (!map?.markers.some((item) => item.key === marker && (!layers || layers.includes(item.layer)))) return null;
  }
  const reference = {
    id: atlas.id,
    ...(follow ? {} : { revision: atlas.revision }),
    ...(sheet || layers || marker ? { sheet: selected.key } : {}),
    ...(branch ? { branch } : {}),
    ...(at === undefined ? {} : { at }),
    ...(marker ? { marker } : {}),
    ...(layers ? { layers } : {}),
    ...(note.trim() ? { note: note.trim() } : {}),
  };
  return isAtlasReference(reference) ? reference : null;
}
