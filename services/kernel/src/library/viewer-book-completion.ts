import type { Release } from '@rezics/definitions';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import { resolveLibraryProfilePin, type LibraryProfilePin } from './profile.ts';

export type BookProfilePin = Extract<LibraryProfilePin, { provenance: 'profile' }>;

export function readBookProfilePin(value: unknown): BookProfilePin | null {
  try {
    const pin = decodeLibraryProfilePin(value);
    if (
      pin?.provenance === 'profile' &&
      ((pin.acceptingType === 'schema:Book' && pin.profileId === 'book.reading') ||
        (pin.acceptingType === 'bf:Instance' && pin.profileId === 'book.edition'))
    )
      return pin;
  } catch {
    // Malformed historical metadata supplies no completion evidence.
  }
  return null;
}

export function isCompletedBookState(
  snapshot: { digest: string; release: Release },
  pin: BookProfilePin,
  entryState: string,
): boolean {
  const profile = resolveLibraryProfilePin(snapshot, pin);
  return profile?.entryStateSet?.states.find(({ id }) => id === entryState)?.role === 'completed';
}
