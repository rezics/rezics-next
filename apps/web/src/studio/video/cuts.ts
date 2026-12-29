import { videoDestinations, type VideoResolution, type VideoSource } from '@rezics/definitions/video';
import { uuidValue } from './format';

export type Cut = {
  timelineId: string;
  hosted: VideoSource[];
  external: ReturnType<typeof videoDestinations>;
};

/** One choice per exact cut on this page. Keep the individual sources and their own language evidence. */
export function availableCuts(page: VideoResolution, subjectId: string, exact?: string): Cut[] {
  if (page.blocked) return [];
  const cuts = new Map<string, Cut>();
  function group(id?: string) {
    if (!id || !uuidValue.test(id) || (exact && exact !== id)) return;
    const existing = cuts.get(id);
    if (existing) return existing;
    const cut: Cut = { timelineId: id, hosted: [], external: [] };
    cuts.set(id, cut);
    return cut;
  }
  // Conflicting spellings of a provider destination must be resolved before filtering by ID.
  for (const item of videoDestinations(page.watch)) group(item.statement.timelineId)?.external.push(item);
  for (const source of page.sources) if (source.subjectId === subjectId) group(source.timelineId)?.hosted.push(source);
  return [...cuts.values()];
}

export type CutChoice =
  | { kind: 'new' }
  | { kind: 'saved'; id: string }
  | { kind: 'browse'; cut?: Cut; confirmed?: boolean }
  | { kind: 'manual'; id: string; confirmed?: boolean };

/** Omit a new ID even on edit. An unfinished comparison must never silently create a new cut. */
export function chosenCut(choice: CutChoice): string | undefined | null {
  if (choice.kind === 'new') return undefined;
  if (choice.kind === 'saved') return choice.id;
  if (!choice.confirmed) return null;
  const id = choice.kind === 'browse' ? choice.cut?.timelineId : choice.id.trim().toLowerCase();
  return id && uuidValue.test(id) ? id : null;
}
