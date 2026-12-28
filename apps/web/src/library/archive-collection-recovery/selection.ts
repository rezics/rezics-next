import { isCatalogueTarget } from '@rezics/operations/resource';
import {
  RECOVERY_ID,
  RECOVERY_SELECTED_OCCURRENCES,
  type RecoveryOccurrence,
  type RecoveryReviewBody,
} from './contract';

export type SelectedOccurrence = RecoveryOccurrence;
export type OccurrenceSelection = ReadonlyMap<string, SelectedOccurrence>;

export function canSelectOccurrence(occurrence: RecoveryOccurrence): boolean {
  return !occurrence.notePresent || occurrence.noteValid;
}

export function toggleOccurrence(selected: OccurrenceSelection, occurrence: RecoveryOccurrence): OccurrenceSelection {
  const next = new Map(selected);
  if (next.has(occurrence.sourceOccurrenceId)) {
    next.delete(occurrence.sourceOccurrenceId);
    return next;
  }
  if (next.size >= RECOVERY_SELECTED_OCCURRENCES || !canSelectOccurrence(occurrence)) return selected;
  next.set(occurrence.sourceOccurrenceId, structuredClone(occurrence));
  return next;
}

export function togglePage(selected: OccurrenceSelection, page: readonly RecoveryOccurrence[]): OccurrenceSelection {
  const available = page.filter(canSelectOccurrence);
  const allSelected = available.every((row) => selected.has(row.sourceOccurrenceId));
  const next = new Map(selected);
  if (allSelected) {
    for (const row of available) next.delete(row.sourceOccurrenceId);
    return next;
  }
  for (const row of available) {
    if (next.size >= RECOVERY_SELECTED_OCCURRENCES) break;
    next.set(row.sourceOccurrenceId, structuredClone(row));
  }
  return next;
}

export function makeReviewBody(input: {
  collectionId: string;
  selected: OccurrenceSelection;
  targets: ReadonlyMap<string, string | null>;
  presentationKind?: RecoveryReviewBody['presentationKind'];
}): RecoveryReviewBody {
  const occurrences = [...input.selected.values()];
  return {
    collectionId: input.collectionId,
    presentationKind: input.presentationKind ?? null,
    selectedOccurrenceIds: occurrences.map((row) => row.sourceOccurrenceId),
    mappings: subjectSources(input.selected).map((sourceSubjectId) => ({
      sourceSubjectId,
      targetSubjectId: input.targets.get(sourceSubjectId) ?? null,
    })),
  };
}

export function selectionLimitReached(selected: OccurrenceSelection): boolean {
  return selected.size >= RECOVERY_SELECTED_OCCURRENCES;
}

function mappingSource({ sourceTarget, orderPresent }: RecoveryOccurrence) {
  return orderPresent && isCatalogueTarget(sourceTarget) && RECOVERY_ID.test(sourceTarget.id) ? sourceTarget.id : null;
}

/** Selection positions belong to the ordered notes. The request still uses the native source keys. */
export function reviewOccurrences(selected: OccurrenceSelection) {
  const ordered = [...selected.values()]
    .sort((a, b) => {
      if (a.orderKey !== b.orderKey) return a.orderKey < b.orderKey ? -1 : 1;
      return a.sourceOccurrenceId.localeCompare(b.sourceOccurrenceId);
    })
    .map((row, index) => ({ row, number: index + 1, source: mappingSource(row) }));
  const groups = new Map<string, typeof ordered>();
  for (const item of ordered) {
    if (!item.source) continue;
    const group = groups.get(item.source);
    if (group) group.push(item);
    else groups.set(item.source, [item]);
  }
  return { ordered, groups };
}

export function subjectSources(selected: OccurrenceSelection): string[] {
  const ids = new Set<string>();
  for (const row of selected.values()) {
    const source = mappingSource(row);
    if (source) ids.add(source);
  }
  return [...ids].sort();
}
