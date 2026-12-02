/** A missing or withheld current source cannot produce an exit notice. */
export function geoPlaceTransition(
  before: boolean,
  after: boolean,
  currentLocationKnown: boolean,
): 'entered' | 'left' | null {
  if (!currentLocationKnown || before === after) return null;
  return after ? 'entered' : 'left';
}
