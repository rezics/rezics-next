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

export function references(value: Content) {
  return [...(value.folder ? [value.folder] : []), ...(value.tags ?? []), ...(value.links ?? [])];
}

export function spentCodes(view: View, item: string) {
  return new Set(
    view.history.flatMap((moment) =>
      moment.entries.flatMap((entry) => (entry.item === item ? (entry.value.spent ?? []) : [])),
    ),
  );
}

export function password() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => alphabet[n % alphabet.length]).join('');
}
