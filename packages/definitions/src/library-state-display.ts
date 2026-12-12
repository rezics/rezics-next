import type { Release } from './portable.ts';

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
