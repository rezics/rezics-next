import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { Entry } from '@rezics/vault';
import { SortMenu } from '@rezics/ui/sort-selector';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Pagination } from '@rezics/ui/shadcn/pagination';
import { folderPath, itemFolder, type OrganizationView } from '@rezics/vault/view';
import { references, type Groups } from './model';
import { items, kinds } from './messages';

export function itemAddress(value: Entry['value']) {
  return websiteHost(value) ?? value.url ?? '';
}

// Other item types can have a free-form address. For website items return an
// empty string on failure so the raw URL never becomes the fallback.
export function websiteHost({ kind, url: address }: Entry['value']) {
  if (!['login', 'password', 'passkey', 'website'].includes(kind)) return;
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

export function useItemOrder(first: () => void) {
  const [sort, setSort] = useState<'title' | 'vault'>('title');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  function sortMenu(label: string, count: number, multipleVaults = false) {
    if (count < 2) return null;
    const title = { value: 'title', label: items.title } as const;
    return (
      <SortMenu<'title' | 'vault'>
        label={label}
        value={sort}
        options={multipleVaults || sort === 'vault' ? [title, { value: 'vault', label: 'Vault' }] : [title]}
        onValueChange={(field) => {
          first();
          setSort(field);
        }}
        direction={{
          label: 'Direction',
          ascending: 'A to Z',
          descending: 'Z to A',
          value: direction,
          onValueChange: (value) => {
            first();
            setDirection(value);
          },
        }}
      />
    );
  }
  return { sort, direction, sortMenu };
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
  function showPage(next: number) {
    setPage(next);
    const region = search.current?.closest('section, main');
    region?.scrollTo(0, 0);
    region?.scrollIntoView({ block: 'start' });
  }
  function controls(total: number) {
    const pages = Math.ceil(total / size);
    if (pages <= 1) return null;
    const index = Math.min(page, pages - 1);
    function go(next: number) {
      search.current?.focus({ preventScroll: true });
      showPage(next);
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
    first: () => showPage(0),
    query: query.trim().toLocaleLowerCase(),
    update,
    clear,
    input,
    slice,
    controls,
  };
}
