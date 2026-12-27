import type { DiscoveryKinds } from './discovery';
import type { GridDraft } from './asset-criteria';
import type { FilterDocument } from '@rezics/filter';

export type FilterDraftBaseline = {
  condition?: FilterDocument | undefined;
  languages?: string[] | undefined;
  type?: string | undefined;
  kinds?: string[] | undefined;
  facets?: Record<string, string[]> | undefined;
};

export type FilterDraftState = FilterDraftBaseline & {
  key: string;
  attempted: boolean;
  grid?: GridDraft | null;
  kindNames?: { owner: string; values: DiscoveryKinds['values'] } | undefined;
  tagNames?: { owner: string; values: ReadonlyMap<string, string> } | undefined;
};

export function createFilterDraft(key: string, baseline: FilterDraftBaseline): FilterDraftState {
  return { ...baseline, key, condition: baseline.condition, languages: baseline.languages, attempted: false };
}

export function resetFilterDraft(
  draft: FilterDraftState,
  expectedKey: string,
  currentKey: string,
  baseline: FilterDraftBaseline,
): FilterDraftState {
  if (expectedKey !== currentKey || draft.key !== expectedKey) return draft;
  return createFilterDraft(expectedKey, baseline);
}
