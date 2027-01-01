import type { SubjectMap } from '@rezics/document';
import {
  atlasPeriod,
  atlasTarget,
  type AtlasDefinition,
  type AtlasSheet,
  type AtlasWindow,
} from '@rezics/document/atlas';
import { disclosed, sheetPath } from './reader-model';
import { initialLayers } from '../threads/subject-boards/map-reading';

type Location = { sheet: AtlasSheet; marker: string; at: number; branch: string | undefined };

// The journal does not store a date. Pick the legal date nearest the opening of this revision.
export function markLocations({ initial, branches, sheets }: AtlasDefinition, target: string) {
  const index = new Map(sheets.map((sheet) => [sheet.key, sheet]));
  const context = { revealed: new Set<AtlasWindow>() };
  const visible = (item: AtlasWindow) => disclosed(item, context);
  const choices: Location[] = [];
  function include(sheet: AtlasSheet, marker: string) {
    const period = atlasPeriod(index, sheet, marker);
    if (!period) return;
    const at = Math.max(period.from, Math.min(initial, period.until));
    choices.push({ sheet, marker, at, branch: period.branch ?? branches[0] });
  }
  if (target.startsWith('shared:')) {
    for (const sheet of sheets) {
      if (!sheetPath(index, sheet.key).every(visible)) continue;
      for (const binding of sheet.bindings) {
        if (visible(binding) && atlasTarget(sheet.key, binding.marker, binding) === target)
          include(sheet, binding.marker);
      }
    }
    return choices;
  }
  let pair: unknown;
  try {
    pair = JSON.parse(target);
  } catch {
    return choices;
  }
  if (!Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') return choices;
  const sheet = index.get(pair[0]);
  if (!sheet || !sheetPath(index, sheet.key).every(visible)) return choices;
  const marker: string = pair[1];
  const binding = sheet.bindings.find((item) => item.marker === marker);
  if ((!binding || visible(binding)) && atlasTarget(sheet.key, marker, binding) === target) include(sheet, marker);
  return choices;
}

// Never use the private target itself as an address or label.
export function visibleLocation(map: SubjectMap, key: string) {
  const index = map.markers.findIndex((item) => item.key === key);
  const marker = map.markers[index];
  if (marker && initialLayers(map).has(marker.layer)) return { marker, index };
}
