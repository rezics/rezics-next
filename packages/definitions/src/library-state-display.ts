import type { LibraryProfile, LibraryProgressUnit, Release } from './portable.ts';

type StateLabels = Record<string, Record<string, string>>;
type StateDisplay = { legacy: StateLabels; byType: Record<string, StateLabels> };

/** The fixed vocabulary covers most types. Keep a complete label set for each distinct current state. */
export function libraryStateDisplay(release: Pick<Release, 'types' | 'libraryProfiles'>): StateDisplay {
  const profiles = release.libraryProfiles;
  const legacy = Object.fromEntries(
    (profiles?.['legacy-fixed-v1']?.entryStateSet?.states ?? []).map(({ id, labels }) => [id, labels]),
  );
  const byType = Object.fromEntries(
    Object.entries(release.types).flatMap(([type, definition]) => {
      const id = definition.library?.profileId;
      if (!profiles || !id || !Object.hasOwn(profiles, id)) return [];
      const states = profiles[id]?.entryStateSet?.states ?? [];
      const changed = states.filter(
        ({ id, labels }) => !Object.hasOwn(legacy, id) || JSON.stringify(legacy[id]) !== JSON.stringify(labels),
      );
      return changed.length ? [[type, Object.fromEntries(changed.map(({ id, labels }) => [id, labels]))] as const] : [];
    }),
  );
  return { legacy, byType };
}

export function libraryDisplayLabels(display: StateDisplay, type: string, state: string) {
  const current = Object.hasOwn(display.byType, type) ? display.byType[type] : undefined;
  if (current && Object.hasOwn(current, state)) return current[state];
  return Object.hasOwn(display.legacy, state) ? display.legacy[state] : undefined;
}

type CompletedUnits = Record<string, Pick<LibraryProgressUnit, 'labels' | 'countForms' | 'dimension'>>;
type CompletedDisplay = { legacy: CompletedUnits; byType: Record<string, CompletedUnits> };

function completedUnits(profile?: LibraryProfile): CompletedUnits {
  const group = profile?.progress?.allowed.find(({ mode }) => mode === 'completed_units');
  return Object.fromEntries(
    (group?.units ?? []).map(({ id, labels, countForms, dimension }) => [
      id,
      {
        labels,
        ...(countForms !== undefined && { countForms }),
        ...(dimension !== undefined && { dimension }),
      },
    ]),
  );
}

/** Display stored counts only. Scalar and cursor units cannot supply a noun for completed units. */
export function completedUnitDisplay(release: Pick<Release, 'types' | 'libraryProfiles'>): CompletedDisplay {
  const profiles = release.libraryProfiles;
  const legacy = completedUnits(profiles?.['legacy-fixed-v1']);
  const byType = Object.fromEntries(
    Object.entries(release.types).flatMap(([type, definition]) => {
      const id = definition.library?.profileId;
      if (!profiles || !id || id === 'legacy-fixed-v1' || !Object.hasOwn(profiles, id)) return [];
      const units = completedUnits(profiles[id]);
      return Object.keys(units).length ? [[type, units] as const] : [];
    }),
  );
  return { legacy, byType };
}

export function completedUnitForType(display: CompletedDisplay, type: string, unit: string) {
  const current = Object.hasOwn(display.byType, type) ? display.byType[type] : undefined;
  if (current && Object.hasOwn(current, unit)) return current[unit];
  return Object.hasOwn(display.legacy, unit) ? display.legacy[unit] : undefined;
}
