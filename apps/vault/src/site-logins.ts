import { searchPrefixes } from './references';
import type { Entry, State, View } from '@rezics/vault';
import { passwordItem, folderPath, itemFolder, organization } from '@rezics/vault/view';
import { group, itemAudience, writable } from './model';
import { loginFields, origin } from './site-origin';
import { blocked } from './site-exceptions';

export type Login = ReturnType<typeof logins>[number];

export function logins(state: State, site: string) {
  return blocked(state, site) ? [] : savedLogins(state, site);
}

// Manual item management remains available for sites with a blocked toolbar action.
export function savedLogins(state: State, site: string) {
  return siteEntries(state, site, false);
}

export function trashedLogins(state: State, site: string) {
  return state.delegation || blocked(state, site) ? [] : siteEntries(state, site, true);
}

// An older local copy can remain readable after delivery stops. Website
// choices require a current item or vault grant in addition to readable data.
function granted(view: View, profile: string, item: string) {
  return view.directory.members.some(
    (member) => member.id === profile && (member.item === null || member.item === item),
  );
}

function currentLogin(row: Entry) {
  return !row.deleted && !row.redacted && !row.destroyed && !row.invalid && passwordItem(row.value);
}

// A conflict belongs to the manual library. Keep its summary distinct from
// Login so a current branch can never be passed to a website action.
export function siteConflicts(state: State, site: string) {
  const profile = state.profileId;
  if (!profile || state.locked || blocked(state, site)) return [];
  return state.vaults.flatMap((view) =>
    [...group(view.heads).values()].flatMap((versions) => {
      if (versions.length < 2) return [];
      const item = versions[0]!.item;
      if (!granted(view, profile, item)) return [];
      const readable = versions.filter(currentLogin);
      const rows = readable.filter((row) => origin(row.value.url) === site);
      if (!rows.length) return [];
      const audience = itemAudience(view, profile, item);
      const readOnly = !!state.delegation || !writable(view, profile, item);
      return [
        {
          // audience.key includes profile and vault IDs, vault name and all readers.
          id: JSON.stringify([
            item,
            view.directory.epoch,
            audience.key,
            readOnly,
            versions.map((row) => [row.id, !!row.redacted, !!row.destroyed, !!row.invalid, !!row.deleted]).sort(),
            rows.map((row) => row.id).sort(),
          ]),
          vault: view.directory.id,
          name: view.name,
          item,
          title: [...new Set(rows.map((row) => row.title))].join(' / '),
          ambiguous: state.vaults.some((other) => other !== view && other.name === view.name),
          otherSites: rows.length !== readable.length,
          usernames: [...new Set(rows.flatMap((row) => (row.value.username ? [row.value.username] : [])))],
          readOnly,
          readers: audience.readers,
        },
      ];
    }),
  );
}

function siteEntries(state: State, site: string, deleted: boolean) {
  const profile = state.profileId;
  if (state.locked || !profile) return [];
  const counts = new Map<string, number>();
  const names = new Map<string, Set<string>>();
  const matches = state.vaults.flatMap((view) => {
    const groups = group(view.heads);
    const org = organization(view);
    return Array.from(groups.values()).flatMap((versions) => {
      const current = versions[0];
      if (
        !current ||
        versions.length !== 1 ||
        !granted(view, profile, current.item) ||
        current.deleted !== deleted ||
        current.destroyed ||
        current.redacted ||
        current.invalid
      )
        return [];
      const { title, url } = current.value;
      if (!passwordItem(current.value)) return [];
      if (current.value.account) {
        const account = groups.get(current.value.account);
        const root = account?.[0];
        if (
          account &&
          (account.length !== 1 ||
            !root ||
            root.deleted ||
            root.invalid ||
            root.redacted ||
            root.destroyed ||
            root.value.kind !== 'login' ||
            root.value.username !== current.value.username ||
            origin(root.value.url) !== origin(url))
        )
          return [];
      }
      // A trash summary can identify an account without a recoverable password.
      const { username, hasSecret, site: address } = loginFields(url, current.value.username, current.hasSecret);
      if (!username || (!deleted && !hasSecret) || address !== site) return [];
      const path = folderPath(org, itemFolder(org, current))
        .map((row) => row.title)
        .join(' / ');
      const audience = itemAudience(view, profile, current.item);
      const readOnly = !!state.delegation || !writable(view, profile, current.item);
      const label = JSON.stringify([title, username, view.name, path, audience.readers, readOnly]);
      const visible = deleted ? JSON.stringify([label, current.moment?.recorded?.slice(0, 19)]) : label;
      counts.set(visible, (counts.get(visible) ?? 0) + 1);
      const vaults = names.get(view.name) ?? new Set<string>();
      vaults.add(view.directory.id);
      names.set(view.name, vaults);
      return [
        {
          // A change to the reviewed location or audience also invalidates the choice.
          id: JSON.stringify([current.id, current.item, view.directory.epoch, audience.key, label]),
          deleted,
          item: current.item,
          account: current.value.account,
          epoch: view.directory.epoch,
          title,
          username,
          path,
          audience,
          readOnly,
          label: visible,
          site,
          initial: current.parents.length === 0,
          prior: current.parents.length === 1 ? current.parents[0] : undefined,
          recorded: current.moment?.recorded,
          revision: current.id,
          versionStart: current.versionStart ?? current.id,
          vaultId: view.directory.id,
          vault: view.name,
        },
      ];
    });
  });
  const items = searchPrefixes(matches.map((row) => row.item));
  const vaults = searchPrefixes(matches.map((row) => row.vaultId));
  return matches.map(({ label, ...login }) => ({
    ...login,
    duplicate: counts.get(label)! > 1,
    shortId: items.get(login.item),
    shortVault: vaults.get(login.vaultId),
    repeatedVault: names.get(login.vault)!.size > 1,
  }));
}

export function matchesLogin(
  entry: Entry | undefined,
  login: Login,
  site: string,
  deleted = false,
): entry is Entry & { value: { secret: string } } {
  return (
    !!entry &&
    entry.id === login.revision &&
    entry.item === login.item &&
    entry.deleted === deleted &&
    !entry.redacted &&
    !entry.destroyed &&
    !entry.invalid &&
    passwordItem(entry.value) &&
    !!entry.value.secret &&
    entry.value.username === login.username &&
    origin(entry.value.url) === site
  );
}
