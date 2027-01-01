import type { ReleaseRef } from '@rezics/distribution/solver';
import { bundledNamespace, readRelease, sameRelease, type Release } from './release';

export type Installation = ReleaseRef & {
  sites: string[];
  enabled: boolean;
  storageId: string;
  channel: string;
  bootstrap: string;
};

export type Catalogue = {
  revision: string;
  releases: Release[];
  installed: Installation[];
};

export type Edit =
  | { type: 'save'; source: string }
  | { type: 'delete'; release: ReleaseRef }
  | { type: 'apply'; release: ReleaseRef; sites: string[]; enabled: boolean }
  | { type: 'uninstall'; release: ReleaseRef };

export const catalogueChanged = 'Your catalogue changed. Review this release again.';

export type ManagerCommand =
  | { type: 'status' }
  | { type: 'load' }
  | { type: 'dismiss'; id: string }
  | { type: 'edit'; revision: string; edit: Edit };

export type ManagerState = { book: Catalogue; available: boolean; failed: string[] };

export function renew(previous: Installation, sites: string[], enabled: boolean): Installation {
  return { ...previous, sites, enabled, channel: crypto.randomUUID(), bootstrap: crypto.randomUUID() };
}

export function editCatalogue(book: Catalogue, edit: Edit): Catalogue {
  const updated = { ...book, revision: crypto.randomUUID() };
  if (edit.type === 'save') {
    const release = readRelease(edit.source);
    const existing = book.releases.find((item) => sameRelease(item, release));
    if (existing) {
      if (existing.source === release.source) return book;
      throw new Error('That version already has different code. Increase @version or change @namespace.');
    }
    if (release.namespace === bundledNamespace) throw new Error('Choose your own @namespace for this copy.');
    if (book.releases.filter((item) => item.namespace !== bundledNamespace).length >= 48)
      throw new Error('The catalogue holds 48 local releases. Remove a release first.');
    return { ...updated, releases: [...book.releases, release] };
  }

  const release = book.releases.find((item) => sameRelease(item, edit.release));
  if (!release) throw new Error('This release is no longer available.');
  const previous = book.installed.find((item) => item.packageId === release.packageId);
  if (edit.type === 'delete') {
    if (release.namespace === bundledNamespace || (previous && sameRelease(previous, release)))
      throw new Error('Only uninstalled local releases can be deleted.');
    return { ...updated, releases: book.releases.filter((item) => item !== release) };
  }

  const installed = book.installed.filter((item) => item !== previous);
  if (edit.type === 'uninstall') {
    if (!previous || !sameRelease(previous, release)) throw new Error('Check the installed version first.');
    return { ...updated, installed };
  }
  if (edit.type !== 'apply') throw new Error('Unknown change.');
  const sites = [...new Set(edit.sites)];
  if (sites.some((site) => !release.sites.includes(site)) || (edit.enabled && !sites.length))
    throw new Error('Choose a site listed by the release.');
  const storageId = previous && sameRelease(previous, release) ? previous.storageId : crypto.randomUUID();
  installed.push({
    packageId: release.packageId,
    releaseId: release.releaseId,
    sites,
    enabled: edit.enabled,
    storageId,
    bootstrap: crypto.randomUUID(),
    channel: crypto.randomUUID(),
  });
  return { ...updated, installed };
}

export function withoutLostSites(book: Catalogue, origins: string[]) {
  let changed = false;
  const installed = book.installed.map((entry) => {
    const sites = entry.sites.filter((site) => origins.includes(site));
    if (sites.length === entry.sites.length) return entry;
    changed = true;
    return renew(entry, sites, entry.enabled && sites.length > 0);
  });
  return changed ? { ...book, revision: crypto.randomUUID(), installed } : book;
}

export function unusedSites(before: Catalogue, after: Catalogue) {
  const active = new Set(after.installed.flatMap((entry) => entry.sites));
  return [...new Set(before.installed.flatMap((entry) => entry.sites))].filter((site) => !active.has(site));
}
