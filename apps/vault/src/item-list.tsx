import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { Entry } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Pagination } from '@rezics/ui/shadcn/pagination';
import { folderPath, itemFolder, type OrganizationView } from '@rezics/vault/view';
import { references, type Groups } from './model';
import { items, kinds } from './messages';

// Free-form URLs can include credentials, invitation links or session parameters.
// Only the parsed host belongs in the list or the search index.
export function itemAddress({ kind, url: address }: Entry['value']) {
  if (!['login', 'password', 'passkey', 'website'].includes(kind)) return address ?? '';
  if (!address?.trim()) return '';
  try {
    const url = new URL(address.includes('://') ? address : 'https://' + address);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.host;
  } catch {
    // A display name or malformed address has no searchable host.
  }
  return '';
}

// Index only summary fields. Rebuild when this vault's visible heads change.
export function searchIndex(groups: Groups, org: OrganizationView, shared: OrganizationView) {
  const index = new Map<string, string>();
  for (const versions of groups.values())
    for (const { id, item, value, credential } of versions) {
      index.set(
        id,
        [
          value.title,
          value.username,
          itemAddress(value),
          credential?.rpId,
          kinds[value.kind],
          ...[org, shared].flatMap((index) => {
            const place = index.places.get(item);
            return [
              ...folderPath(index, itemFolder(index, { item, value })).map((row) => row.title),
              ...[...(place?.tags ?? [])].map((tag) => index.labels.get(tag)?.title),
            ];
          }),
          ...references(value).flatMap((id) => groups.get(id)?.map((row) => row.value.title) ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase(),
      );
    }
  return (row: Entry) => index.get(row.id) ?? '';
}

export function useItemList(size: number) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  function update(value: string, position = 0) {
    setPage(Math.floor(position / size));
    setQuery(value);
  }
  function clear() {
    update('');
    search.current?.focus();
  }
  function slice<T>(items: T[]) {
    const index = Math.min(page, Math.max(0, Math.ceil(items.length / size) - 1));
    return items.slice(index * size, (index + 1) * size);
  }
  function controls(total: number) {
    const pages = Math.ceil(total / size);
    if (pages <= 1) return null;
    const index = Math.min(page, pages - 1);
    function go(next: number) {
      setPage(next);
      search.current?.focus({ preventScroll: true });
      const region = search.current?.closest('section, main');
      region?.scrollTo(0, 0);
      region?.scrollIntoView({ block: 'start' });
    }
    return (
      <Pagination aria-label={items.results} className="items-center gap-3 py-4">
        <Button
          size="icon"
          variant="outline"
          className="ui-touch-target"
          aria-label={items.previous}
          disabled={!index}
          onClick={() => go(index - 1)}
        >
          <ChevronLeft />
        </Button>
        <span role="status" className="tabular-nums">
          {items.page(index + 1, pages)}
        </span>
        <Button
          size="icon"
          variant="outline"
          className="ui-touch-target"
          aria-label={items.next}
          disabled={index === pages - 1}
          onClick={() => go(index + 1)}
        >
          <ChevronRight />
        </Button>
      </Pagination>
    );
  }
  function input(label: string, hint: string, onSearch?: () => void) {
    return (
      <div className="relative min-w-0 flex-1">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={search}
          type="search"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          className="pl-9"
          value={query}
          aria-label={label}
          placeholder={hint}
          onChange={(event) => {
            update(event.target.value);
            onSearch?.();
          }}
        />
      </div>
    );
  }
  return {
    search,
    first: () => setPage(0),
    query: query.trim().toLocaleLowerCase(),
    update,
    clear,
    input,
    slice,
    controls,
  };
}
