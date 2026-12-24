import { shortenIdentifier } from '@rezics/ui/short-identifier';

type CollectionIdentity = { id: string; title: string; description?: string | null | undefined };
export type CollectionComparison = { label: string; note: string; peers?: string[] };

function comparable(text: string) {
  return text.trim().normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ');
}

// Compare only titles disclosed together. Use the owner's words if the displayed excerpt resolves the tie.
export function compareCollectionTitles(rows: readonly CollectionIdentity[]) {
  const groups = new Map<string, CollectionIdentity[]>();
  const result = new Map<string, CollectionComparison>();
  for (const row of rows) {
    const key = comparable(row.title);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const peers = group.map(({ id }) => id);
    const notes = group.map(({ description }) => {
      const text = description?.trim().replace(/\s+/gu, ' ') ?? '';
      const chars = Array.from(text);
      return chars.length > 96
        ? chars
            .slice(0, 96)
            .join('')
            .replace(/\s\S{1,20}$/u, '') + '…'
        : text;
    });
    const keys = notes.map(comparable);
    group.forEach(({ id, title }, i) => {
      const unique = notes[i] && keys.indexOf(keys[i]!) === keys.lastIndexOf(keys[i]!);
      const note = unique ? notes[i]! : shortenIdentifier(id, peers);
      result.set(id, { label: title + ' · ' + note, note, ...(unique ? {} : { peers }) });
    });
  }
  return result;
}
