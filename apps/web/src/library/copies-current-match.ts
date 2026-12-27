import { sameCopiesAddress, matchesInventory, type CopiesAddress } from './copies-query';
import type { CopiesCurrentRead } from './copies-actions';

export function matchesCopiesRead(value: CopiesCurrentRead | undefined, subject: string, address: CopiesAddress) {
  return (
    value?.sessionSubject === subject &&
    !!value.requested &&
    sameCopiesAddress(value.requested, address) &&
    value.page?.signedIn &&
    value.page.subjectId === address.subjectId &&
    (!value.page.selectedSubject ||
      (value.page.inventoryState !== 'forbidden' && value.page.selectedSubject.id === address.subjectId)) &&
    (value.page.kind ?? null) === address.kind &&
    (value.page.status ?? null) === address.status &&
    value.page.platformId === address.platformId &&
    value.page.location === address.location &&
    value.page.locationState === address.locationState &&
    (value.page.requestedCursor ?? null) === address.cursor &&
    value.page.copies.every((copy) => matchesInventory(copy, address)) &&
    (!address.subjectId || value.page.copies.every((copy) => !copy.subject || copy.subject.id === address.subjectId))
  );
}
