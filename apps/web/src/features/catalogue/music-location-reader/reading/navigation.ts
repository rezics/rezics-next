import { subjectVisitReturn } from '../../../pages/subject-visit-navigation';
import { musicReleaseRoute } from '../../music-release-reader/navigation';
import type { MusicLocationAddress, MusicLocationRead, MusicLocationSnapshot } from '../model';

/** A public return restores only a window of the same currently admitted Subject. Never restore native sessions. */
export function musicLocationReturn(
  href: string | undefined,
  snapshot: MusicLocationSnapshot,
  locale: string,
  realm?: string,
) {
  const accepted = subjectVisitReturn(href, locale);
  if (!accepted) return;
  const url = new URL(accepted, 'https://rezics.invalid');
  const segments = url.pathname.split('/');
  if (
    segments.length !== 5 ||
    segments[2] !== 'subjects' ||
    segments[3] !== snapshot.id ||
    (url.searchParams.get('realm') ?? undefined) !== realm ||
    url.searchParams.get('context') !== snapshot.context
  )
    return;
  const { address, focus } = musicReleaseRoute(url.search, { id: snapshot.id, context: snapshot.context });
  if (
    !address.stream ||
    !focus ||
    address.expectedRevision !== snapshot.revision ||
    address.expectedDigest !== snapshot.release
  )
    return;
  return { stream: address.stream, cursor: address.cursor, occurrence: focus.holder + ':' + focus.statementId };
}

type Ready = Extract<MusicLocationRead, { ok: true }>;
export type NavigationIntent = 'open' | 'stream' | 'more' | 'previous' | 'start';
export type Request = { address: MusicLocationAddress; intent: NavigationIntent; first?: boolean };
export type Accepted = { page: Ready; address: MusicLocationAddress };
export type Navigation = {
  accepted?: Accepted | undefined;
  /** Only opaque addresses, never old pages or summaries. The last entry is current. */
  trail: MusicLocationAddress[];
  evicted: boolean;
  rank?: number | undefined;
};
export const maximumAddresses = 8;

/** Preserve the exact request, including its original causal session. */
export function acceptedAddress(address: MusicLocationAddress, page: Ready): MusicLocationAddress {
  return { ...address, ...(page.stream ? { stream: page.stream.key } : {}) };
}

export function accept(navigation: Navigation, request: Request, page: Ready): Navigation {
  const address = acceptedAddress(request.address, page);
  let trail: MusicLocationAddress[];
  let evicted = navigation.evicted;
  let rank = address.cursor && !request.first ? undefined : 1;
  switch (request.intent) {
    case 'previous': {
      const index = navigation.trail.findIndex((entry) => entry.cursor === address.cursor);
      trail = [...navigation.trail.slice(0, Math.max(0, index)), address];
      if (navigation.rank && index >= 0) rank = navigation.rank - (navigation.trail.length - index - 1);
      break;
    }
    case 'more':
      if (navigation.rank) rank = navigation.rank + 1;
      trail = [...navigation.trail, address];
      if (trail.length > maximumAddresses) {
        // Evict oldest first. Going back never invents the address beyond this boundary.
        trail = trail.slice(-maximumAddresses);
        evicted = true;
      }
      break;
    default:
      trail = [address];
      evicted = false;
  }
  return { accepted: { page, address }, trail, evicted, rank };
}

export function previousAddress(navigation: Navigation): MusicLocationAddress | undefined {
  return navigation.trail.at(-2);
}

/** New forward navigation chains the native result session; back/retry use stored addresses unchanged. */
export function streamStart(
  snapshot: MusicLocationAddress,
  stream: string | undefined,
  accepted: Accepted | undefined,
): MusicLocationAddress {
  return {
    ...snapshot,
    ...(stream ? { stream } : {}),
    ...(accepted?.page.session ? { session: accepted.page.session } : {}),
  };
}
