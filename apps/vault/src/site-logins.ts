import type { Entry, State } from '@rezics/vault';
import { group, itemAudience, writable } from './model';
import { blocked } from './site-exceptions';
import { folderPath } from './folders';

export type Login = ReturnType<typeof logins>[number];

export function origin(value?: string) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || value.includes('\\')) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.origin;
  } catch {
    // A free-form host or path is not a verified HTTPS origin.
  }
}

export function logins(state: State, site: string) {
  return blocked(state, site) ? [] : savedLogins(state, site);
}

// Manual item management remains available for sites with a blocked toolbar action.
export function savedLogins(state: State, site: string) {
  const profile = state.profileId;
  if (state.locked || !profile) return [];
  const counts = new Map<string, number>();
  const prefixes = new Map<string, number>();
  const items = new Map<string, number>();
  const matches = state.vaults.flatMap((view) => {
    const groups = group(view.heads);
    return Array.from(groups.values()).flatMap((versions) => {
      const current = versions[0];
      if (
        !current ||
        versions.length !== 1 ||
        current.deleted ||
        current.destroyed ||
        current.redacted ||
        current.invalid
      )
        return [];
      const { kind, title, username, url, folder } = current.value;
      if (kind !== 'login' || typeof username !== 'string' || !username || !current.hasSecret || origin(url) !== site)
        return [];
      const path = folderPath(groups, folder)
        .map((row) => row.value.title)
        .join(' / ');
      const audience = itemAudience(view, profile, current.item);
      const readOnly = !!state.delegation || !writable(view, profile, current.item);
      const label = JSON.stringify([title, username, view.name, path, audience.readers, readOnly]);
      counts.set(label, (counts.get(label) ?? 0) + 1);
      const prefix = current.item.slice(0, 8);
      prefixes.set(prefix, (prefixes.get(prefix) ?? 0) + 1);
      items.set(current.item, (items.get(current.item) ?? 0) + 1);
      return [
        {
          // A change to the reviewed location or audience also invalidates the choice.
          id: JSON.stringify([current.id, current.item, view.directory.epoch, audience.key, label]),
          item: current.item,
          epoch: view.directory.epoch,
          title,
          username,
          path,
          audience,
          readOnly,
          label,
          prefix,
          site,
          prior: current.parents.length === 1 ? current.parents[0] : undefined,
          recorded: current.moment?.recorded,
          revision: current.id,
          vaultId: view.directory.id,
          vault: view.name,
        },
      ];
    });
  });
  return matches.map(({ label, prefix, ...login }) => ({
    ...login,
    duplicate: counts.get(label)! > 1,
    shortId: prefixes.get(prefix) === 1 ? prefix : login.item,
    repeatedItem: items.get(login.item)! > 1,
  }));
}

export function matchesLogin(
  entry: Entry | undefined,
  login: Login,
  site: string,
): entry is Entry & { value: { secret: string } } {
  return (
    !!entry &&
    entry.id === login.revision &&
    entry.item === login.item &&
    !entry.deleted &&
    !entry.redacted &&
    !entry.destroyed &&
    !entry.invalid &&
    entry.value.kind === 'login' &&
    !!entry.value.secret &&
    entry.value.username === login.username &&
    origin(entry.value.url) === site
  );
}
