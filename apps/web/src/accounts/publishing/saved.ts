import type { PublishingAs } from '@rezics/client';
import { routedId } from '../identity-lookup';
import { parseReference, referenceText, type Invitation } from './contract';

export type SavedInvitation = PublishingAs & { name: string };
const prefix = 'rezics:publishing:invitations:';
const changed = 'rezics:publishing:changed';

/** Save only explicitly accepted references and a display hint. Check the current grant on every selection. */
export function savedInvitations(viewer: string): SavedInvitation[] {
  try {
    const raw = localStorage.getItem(prefix + viewer);
    if (!raw || raw.length > 128 * 1024) return [];
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row) => {
      if (typeof row?.reference !== 'string' || typeof row.name !== 'string' || row.name.length > 512) return [];
      const ref = parseReference(row.reference);
      return ref && ref.accountId !== viewer ? [{ ...ref, name: row.name }] : [];
    });
  } catch {
    return [];
  }
}

export function updateInvitations(viewer: string, reference: PublishingAs, author?: Invitation['author']) {
  if (!routedId(viewer) || viewer === reference.accountId || (author && author.id !== reference.accountId))
    return false;
  const target = referenceText(reference);
  const entries = savedInvitations(viewer)
    .map((item) => ({ reference: referenceText(item), name: item.name }))
    .filter((item) => item.reference !== target);
  if (author) entries.unshift({ reference: target, name: publisherName(author) });
  try {
    const value = JSON.stringify(entries);
    if (value.length > 128 * 1024) return false;
    if (entries.length) localStorage.setItem(prefix + viewer, value);
    else localStorage.removeItem(prefix + viewer);
    window.dispatchEvent(new Event(changed));
    return true;
  } catch {
    return false;
  }
}

export function observeInvitations(viewer: string, update: (rows: SavedInvitation[]) => void) {
  function read() {
    update(savedInvitations(viewer));
  }
  function onStorage(event: StorageEvent) {
    if (!event.key || event.key === prefix + viewer) read();
  }
  read();
  window.addEventListener(changed, read);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(changed, read);
    window.removeEventListener('storage', onStorage);
  };
}

export function publisherName(account: Invitation['author']) {
  return account.handle ? '@' + account.handle : account.displayName || account.id;
}
