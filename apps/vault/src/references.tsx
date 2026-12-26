import {
  identityPeers,
  shortenIdentifier,
  ShortIdentifier,
  type ShortIdentifierProps,
} from '@rezics/ui/short-identifier';
import type { View } from '@rezics/vault';
import { folderChoices, type OrganizationView } from '@rezics/vault/view';
import { items, text } from './messages';

const labels = { copy: 'Copy reference', copied: 'Copied', failed: 'Copy this reference manually' };
export function Reference(props: Omit<ShortIdentifierProps, 'labels'>) {
  return <ShortIdentifier prefixLength={8} {...props} labels={labels} />;
}

// Vault search accepts prefixes starting at eight characters. Neighbours in sorted order determine
// the shortest unambiguous prefix, including for imports with a shared timestamp.
export function searchPrefixes(values: readonly string[]) {
  const ids = [...new Set(values)].sort();
  const prefixes = new Map<string, string>();
  for (const [index, id] of ids.entries()) {
    prefixes.set(id, shortenIdentifier(id, ids.slice(Math.max(0, index - 1), index + 2), 8));
  }
  return prefixes;
}

// A choice is already a button. Keep its label searchable without nesting a copy action.
export function ChoiceHint({ item, vault }: { item?: string | undefined; vault?: string | undefined }) {
  return (
    <span className="inline-flex flex-wrap gap-x-2 text-xs font-normal text-muted-foreground">
      {item && (
        <span>
          Item <bdi className="font-mono">{item}</bdi>
        </span>
      )}
      {vault && (
        <span>
          {text.vault} <bdi className="font-mono">{vault}</bdi>
        </span>
      )}
    </span>
  );
}

export function choiceLabels<T>(
  choices: readonly T[],
  id: (choice: T) => string,
  title: (choice: T) => string | undefined,
) {
  const peers = identityPeers(choices, id, (choice) => [title(choice)]);
  const prefixes = searchPrefixes(choices.map(id));
  return new Map(
    choices.map((choice) => {
      const value = id(choice);
      const name = title(choice);
      return [
        value,
        !name ? prefixes.get(value)! : peers.has(value) ? name + ' · ' + prefixes.get(value) : name,
      ] as const;
    }),
  );
}

// Offline creations can have the same name and path, or the same label as a
// built-in action. The empty ID is reserved for actions in native selects.
function destinations(rows: [string, string][], actions: string[]) {
  for (const title of actions) rows.push(['', title]);
  const labels = choiceLabels(
    rows,
    ([id]) => id,
    ([, title]) => title,
  );
  labels.delete('');
  return labels;
}

export function folderNames(org: OrganizationView, exclude?: string) {
  return destinations([...folderChoices(org, exclude)], [items.noFolder, 'New folder…']);
}

export function tagNames(org: OrganizationView) {
  const tags = [...org.labels.values()].filter((label) => label.type === 'tag');
  return destinations(
    tags.map(({ item, title }) => [item, title]),
    ['Any tag', 'Missing tag'],
  );
}

// Keep a repeated label identifiable after navigating into it or narrowing
// the list to one result. The item count may change on the next sync.
export function labelHints(org: OrganizationView) {
  const peers = identityPeers(
    [...org.labels.values()],
    (row) => row.item,
    (row) => [row.type, row.title],
  );
  if (!peers.size) return new Map<string, string>();
  const prefixes = searchPrefixes([...org.labels.keys()]);
  return new Map([...peers.keys()].map((id) => [id, prefixes.get(id)!]));
}

export function VaultOptions({ views }: { views: readonly View[] }) {
  const names = choiceLabels(
    views,
    (view) => view.directory.id,
    (view) => view.name,
  );
  return [...names].map(([id, name]) => (
    <option key={id} value={id}>
      {name}
    </option>
  ));
}
