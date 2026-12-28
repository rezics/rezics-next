import type { MapMarker, SubjectMap } from '@rezics/document';
import type { AtlasDefinition, AtlasSheet, AtlasWindow } from '@rezics/document/atlas';
import type { PreviewScene } from './reader';
import { studioEvents } from './studio-chronology';
import type { ReadingContext, Visit } from './reader-model';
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

function validComparison(view: AtlasRecheck['before'], definition: AtlasDefinition) {
  return (
    dateInRange(view.at, definition.start, definition.end) &&
    (view.through === undefined || dateInRange(view.through, view.at, definition.end)) &&
    (view.branch === undefined ? !definition.branches.length : definition.branches.includes(view.branch)) &&
    (view.chapter === undefined || dateInRange(view.chapter, 1, 1_000_000))
  );
}

// The draft editor has no reader account hints. Only explicit actions in this preview can be replayed.
export type Rehearsal = {
  context: Pick<ReadingContext, 'revealed'>;
  visit: Pick<Visit, 'sheet' | 'layers' | 'requestedLayers'>;
  address: Pick<PreviewScene['address'], 'layers'>;
};

function comparisonIndex(definition: AtlasDefinition, scene: Rehearsal, view: ComparisonView) {
  const revealed = view.rehearsal ? scene.context.revealed : new Set<AtlasWindow>();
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

/** Compare the same validated draft on both sides. The caller supplies only an admitted source drawing. */
export function compareAtlasViews(definition: AtlasDefinition, scene: Rehearsal, a: ComparisonView, b: ComparisonView) {
  if (!validComparison(a, definition) || !validComparison(b, definition)) return;
  const left = comparisonIndex(definition, scene, a);
  const right = comparisonIndex(definition, scene, b);
  return {
    events: () =>
      studioEvents(definition.events).map(({ event, number }) => ({
        event,
        number,
        before: left.index.blocked(event),
        after: right.index.blocked(event),
      })),
    sheets: () =>
      definition.sheets.map((sheet) => ({
        sheet,
        before: left.drawingBlock(sheet),
        after: right.drawingBlock(sheet),
      })),
    closed: (sheet: AtlasSheet) => !!left.drawingBlock(sheet) && !!right.drawingBlock(sheet),
    markers(sheet: AtlasSheet, map: SubjectMap) {
      const before = left.markers(sheet, map);
      const after = right.markers(sheet, map);
      return map.markers.map((marker, i) => ({ marker, number: i + 1, before: before(marker), after: after(marker) }));
    },
  };
}
export type Comparison = NonNullable<ReturnType<typeof compareAtlasViews>>;

// A recheck belongs to the mounted editor. Never hold a scene, results or reveal objects here.
export type AtlasRecheck = {
  before: Omit<ComparisonView, 'rehearsal'>;
  after: Omit<ComparisonView, 'rehearsal'>;
  tab: string;
  sheet: string | undefined;
  query: string;
  changes: boolean;
  target?: string | undefined;
};

export type RecheckProps = {
  kept: AtlasRecheck | undefined;
  keep: (next: AtlasRecheck | undefined) => void;
};

export function readerSettings({ at, branch, chapter, through }: ComparisonView) {
  return { at, branch, chapter, through };
}

export function sameRecheck(left: AtlasRecheck, right: AtlasRecheck) {
  const same = (a: AtlasRecheck['before'], b: AtlasRecheck['before']) =>
    a.at === b.at && a.branch === b.branch && a.chapter === b.chapter && a.through === b.through;
  return (
    same(left.before, right.before) &&
    same(left.after, right.after) &&
    left.tab === right.tab &&
    left.sheet === right.sheet &&
    left.query === right.query &&
    left.changes === right.changes
  );
}

export function canRecheck(definition: AtlasDefinition, kept: AtlasRecheck) {
  // Replacing a drawing allocates a new sheet key, even when the title and marker keys survive.
  return (
    validComparison(kept.before, definition) &&
    validComparison(kept.after, definition) &&
    (kept.tab !== 'markers' || definition.sheets.some((sheet) => sheet.key === kept.sheet))
  );
}
