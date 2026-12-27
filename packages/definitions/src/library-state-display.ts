import type { LibraryProfile, LibraryProgressUnit, Release } from './portable.ts';

type DisplayRelease = Pick<Release, 'types' | 'libraryProfiles'>;
type Display<T> = Record<string, Record<string, T>>;

/** Keep a type's labels and grammatical forms together, without borrowing another type's vocabulary. */
function byType<T>(release: DisplayRelease, project: (profile: LibraryProfile) => Record<string, T>): Display<T> {
  const profiles = release.libraryProfiles;
  return Object.fromEntries(
    Object.entries(release.types).flatMap(([type, definition]) => {
      const id = definition.library?.profileId;
      const profile = profiles && id && Object.hasOwn(profiles, id) ? profiles[id] : undefined;
      if (!profile) return [];
      const values = project(profile);
      return Object.keys(values).length ? [[type, values] as const] : [];
    }),
  );
}

function lookup<T>(display: Display<T>, type: string, id: string): T | undefined {
  const values = Object.hasOwn(display, type) ? display[type] : undefined;
  return values && Object.hasOwn(values, id) ? values[id] : undefined;
}

type StateLabels = Record<string, string>;
export function libraryStateDisplay(release: DisplayRelease) {
  return byType<StateLabels>(release, (profile) =>
    Object.fromEntries((profile.entryStateSet?.states ?? []).map(({ id, labels }) => [id, labels])),
  );
}

export function libraryDisplayLabels(display: Display<StateLabels>, type: string, state: string) {
  return lookup(display, type, state);
}

type CompletedUnit = Pick<LibraryProgressUnit, 'labels' | 'countForms' | 'dimension'>;

/** Scalar and cursor units cannot supply a noun for completed units. */
export function completedUnitDisplay(release: DisplayRelease) {
  return byType<CompletedUnit>(release, (profile) => {
    const group = profile.progress?.allowed.find(({ mode }) => mode === 'completed_units');
    return Object.fromEntries(
      (group?.units ?? []).map(({ id, labels, countForms, dimension }) => [
        id,
        { labels, ...(countForms !== undefined && { countForms }), ...(dimension !== undefined && { dimension }) },
      ]),
    );
  });
}

export function completedUnitForType(display: Display<CompletedUnit>, type: string, unit: string) {
  return lookup(display, type, unit);
}
