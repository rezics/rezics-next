import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';

/** The controller retains a single native page. A direct return must name an admitted predecessor. */
export type VersionMovement = PageMove | { previous: string };
export type VersionAddress = Readonly<{ cursor: string | null; movement: PageMove }>;
export type VersionNavigation = Readonly<{
  admitted: boolean;
  cursor: string | null;
  trail: PageTrail;
  /** Retained on failure, including a failed first page whose cursor is null. */
  staged: VersionAddress | null;
}>;

export function initialVersionNavigation(): VersionNavigation {
  return { admitted: false, cursor: null, trail: startTrail(undefined), staged: null };
}

export function versionAddress(
  navigation: VersionNavigation,
  movement: VersionMovement | 'retry',
  nextCursor: string | null,
): VersionAddress | null {
  const { prior } = navigation.trail;
  if (typeof movement === 'object') {
    return prior.includes(movement.previous) ? { cursor: movement.previous, movement: 'previous' } : null;
  }
  switch (movement) {
    case 'retry':
      return navigation.staged;
    case 'first':
      return { cursor: null, movement };
    case 'previous':
      return prior.length ? { cursor: prior.at(-1) ?? null, movement } : null;
    case 'next':
      return navigation.admitted &&
        nextCursor !== null &&
        nextCursor !== navigation.cursor &&
        !prior.includes(nextCursor)
        ? { cursor: nextCursor, movement }
        : null;
  }
}

/** Failed reads leave both the admitted rank and its bounded address history intact. */
export function admitVersionAddress(navigation: VersionNavigation, address: VersionAddress): VersionNavigation {
  const trail = advanceTrail(
    navigation.trail,
    navigation.cursor ?? undefined,
    address.movement === 'first' ? undefined : (address.cursor ?? undefined),
    address.movement,
  );
  return { admitted: true, cursor: address.cursor, trail, staged: null };
}
