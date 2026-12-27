import type { MapMarker, SubjectMap } from '@rezics/document';
import type { AtlasDefinition, AtlasSheet } from '@rezics/document/atlas';
import type { PreviewScene } from './reader';
import { atlasIndex, mapView, visitSheet, type TimelineBlock } from './reader-model';
import { dateInRange } from './studio-model';

export type ComparisonView = {
  at: number;
  branch: string | undefined;
  through: number | undefined;
  chapter: number | undefined;
  rehearsal: boolean;
};

export function comparisonStart(scene: PreviewScene, rehearsal: boolean): ComparisonView {
  const { at, branch } = scene.visit;
  return { at, branch, through: rehearsal ? scene.index.through : at, chapter: undefined, rehearsal };
}

export function validComparison(view: ComparisonView, definition: AtlasDefinition) {
  return (
    dateInRange(view.at, definition.start, definition.end) &&
    (view.chapter === undefined || dateInRange(view.chapter, 1, 1_000_000))
  );
}

// The draft editor has no reader account hints. Only explicit actions in this preview can be replayed.
export function comparisonIndex(definition: AtlasDefinition, scene: PreviewScene, view: ComparisonView) {
  const revealed = view.rehearsal ? scene.context.revealed : new Set<never>();
  const index = atlasIndex(definition, view, { revealed, chapter: view.chapter }, view.through);
  function drawingBlock(sheet: AtlasSheet) {
    return index.sheetBlock(sheet.key);
  }
  function markers(sheet: AtlasSheet, map: SubjectMap) {
    // A different drawing always opens with its own ordinary layers. Never transfer layer keys between sheets.
    const visit = visitSheet(view, sheet.key);
    if (scene.visit.sheet === sheet.key) {
      visit.layers = view.rehearsal ? scene.visit.layers : null;
      visit.requestedLayers = view.rehearsal ? scene.visit.requestedLayers : scene.address.layers;
    }
    const layers = mapView(visit, map).layers;
    const block = drawingBlock(sheet);
    return (marker: MapMarker): TimelineBlock | 'layer' | undefined =>
      block ?? index.markerBlock(sheet, marker.key) ?? (layers.has(marker.layer) ? undefined : 'layer');
  }
  return { index, drawingBlock, markers };
}

export type ComparisonIndex = ReturnType<typeof comparisonIndex>;
