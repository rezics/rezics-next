import type { Content, Entry, View } from '@rezics/vault';

export function group(entries: Entry[]) {
  const groups = new Map<string, Entry[]>();
  for (const row of entries) {
    const existing = groups.get(row.item);
    if (existing) existing.push(row);
    else groups.set(row.item, [row]);
  }
  return groups;
}
export type Groups = ReturnType<typeof group>;

export function writable(view: View, profile: string, item?: string) {
  return view.directory.members.some(
    (member) => member.id === profile && member.write && (member.item === null || member.item === item),
  );
}

// Directory membership can grant the same profile both vault and item access.
// Emergency standby is a potential release, separate from today's readers.
export function itemAudience(view: View, profile: string, item: string) {
  const { directory } = view;
  const profiles = (members: typeof directory.members) =>
    new Set(members.filter((m) => m.id !== profile && (m.item === null || m.item === item)).map((m) => m.id));
  const others = profiles(directory.members);
  const standby = profiles(directory.standby ?? []);
  for (const id of others) standby.delete(id);
  return {
    readers: others.size,
    standby: standby.size,
    // A reader can change without changing the count.
    key: JSON.stringify([profile, directory.id, view.name, [...others].sort(), [...standby].sort()]),
  };
}

export function references(value: Content) {
  return [...(value.folder ? [value.folder] : []), ...(value.tags ?? []), ...(value.links ?? [])];
}

export function password() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => alphabet[n % alphabet.length]).join('');
}
