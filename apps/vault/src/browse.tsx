import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock3, Folder, FolderPlus, GitMerge, KeyRound, NotebookPen, Plus, Search } from 'lucide-react';
import type { Entry, Kind, View } from '@rezics/vault';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { Details } from './details';
import { Editor, type Draft } from './editor';
import { group, references, writable, type Groups } from './model';
import { kinds } from './ui';
import { items } from './messages';

export type Filter = 'all' | 'totp' | 'trash' | 'conflicts' | 'folders' | `folder:${string}`;

function matches(rows: Entry[], filter: Filter, query: string, groups: Groups) {
  if (filter === 'conflicts' && rows.length < 2) return false;
  return rows.some(({ deleted, value }) => {
    if (filter !== 'conflicts' && (filter === 'trash') !== deleted) return false;
    if (filter === 'totp' && value.kind !== 'totp') return false;
    if (filter === 'folders' && value.kind !== 'folder') return false;
    if (filter.startsWith('folder:') && filter.slice(7) !== value.folder) return false;
    return (
      !query ||
      [
        value.title,
        value.username,
        value.url,
        kinds[value.kind],
        ...references(value).flatMap((id) => groups.get(id)?.map((row) => row.value.title) ?? []),
      ].some((s) => s?.toLocaleLowerCase().includes(query))
    );
  });
}

function icon(kind: Kind, conflict: boolean) {
  if (conflict) return GitMerge;
  if (kind === 'folder') return Folder;
  if (kind === 'totp') return Clock3;
  if (kind === 'note') return NotebookPen;
  return KeyRound;
}

export function Browse({
  view,
  profile,
  filter,
  title,
}: {
  view: View;
  profile: string;
  filter: Filter;
  title: string;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const detail = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => group(view.heads), [view.heads]);
  const rows = groups.get(selected);
  const canAdd = writable(view, profile) && filter !== 'trash' && filter !== 'conflicts';
  const matchesQuery = query.trim().toLocaleLowerCase();
  const results = [...groups.values()]
    .filter((rows) => matches(rows, filter, matchesQuery, groups))
    .sort((a, b) => a[0]!.value.title.localeCompare(b[0]!.value.title));
  function create(kind: Kind) {
    setDraft({
      item: crypto.randomUUID(),
      parents: [],
      value: { kind, title: '', folder: filter.startsWith('folder:') ? filter.slice(7) : undefined },
    });
  }
  const stale = draft?.parents.some(
    (id) => !view.history.some((m) => m.entries.some((row) => row.id === id && !row.destroyed && !row.redacted)),
  );
  useEffect(() => {
    if (selected) {
      detail.current?.scrollTo(0, 0);
      detail.current?.focus();
    }
  }, [selected]);
  const empty = query
    ? items.noResults
    : filter === 'trash'
      ? items.noTrash
      : filter === 'conflicts'
        ? items.noConflicts
        : filter === 'totp'
          ? items.noCodes
          : items.noItems;
  return (
    <div className="grid min-w-0 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(17rem,2fr)_minmax(20rem,3fr)]">
      <section className={cn('min-w-0 lg:overflow-y-auto lg:border-r', rows && 'hidden lg:block')}>
        <div className="sticky top-0 z-10 grid gap-3 bg-background px-4 pt-5 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 flex-1 text-lg font-bold">{title}</h1>
            {canAdd && (
              <>
                {filter !== 'folders' && filter !== 'totp' && (
                  <Button
                    size="icon"
                    variant="ghost"
                    title={items.newFolder}
                    aria-label={items.newFolder}
                    className="ui-touch-target"
                    onClick={() => create('folder')}
                  >
                    <FolderPlus />
                  </Button>
                )}
                <Button
                  className="ui-control"
                  onClick={() => create(filter === 'totp' ? 'totp' : filter === 'folders' ? 'folder' : 'login')}
                >
                  <Plus />
                  {filter === 'folders' ? items.newFolder : items.new}
                </Button>
              </>
            )}
          </div>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={search}
              type="search"
              autoComplete="off"
              spellCheck={false}
              className="pl-9"
              value={query}
              aria-label={items.search}
              placeholder={items.searchHint}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected('');
              }}
            />
          </div>
        </div>
        {results.length ? (
          <ul className="space-y-1 px-2 pb-6">
            {results.map((versions) => {
              const row = versions.find((e) => e.deleted === (filter === 'trash')) ?? versions[0]!;
              const Icon = icon(row.value.kind, versions.length > 1);
              return (
                <ListRow key={row.item} forceOverlay={row.item === selected}>
                  <Button
                    variant="ghost"
                    className="list-row-overlay h-auto w-full min-w-0 justify-start gap-3 rounded-lg p-3 text-left"
                    aria-current={row.item === selected}
                    onClick={() => setSelected(row.item)}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{row.value.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {versions.length > 1
                          ? items.conflicts
                          : row.value.username || row.value.url || kinds[row.value.kind]}
                      </span>
                    </span>
                  </Button>
                </ListRow>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={empty}
            density="compact"
            actions={
              query && (
                <Button variant="outline" onClick={() => setQuery('')}>
                  {items.clear}
                </Button>
              )
            }
          />
        )}
      </section>
      <article
        tabIndex={-1}
        ref={detail}
        className={cn(
          'min-w-0 px-5 py-6 focus:outline-none lg:overflow-y-auto lg:p-8',
          !rows && 'hidden lg:grid lg:place-items-center',
        )}
      >
        {rows ? (
          <>
            <h1 className="sr-only lg:hidden">{title}</h1>
            <Button
              variant="outline"
              className="mb-5 lg:hidden"
              onClick={() => {
                setSelected('');
                requestAnimationFrame(() => search.current?.focus());
              }}
            >
              <ArrowLeft />
              {items.back}
            </Button>
            <Details
              key={selected}
              view={view}
              rows={rows}
              groups={groups}
              writable={writable(view, profile, selected)}
              owner={view.directory.owner === profile}
              follow={setSelected}
              edit={(row) => setDraft({ item: row.item, value: row.value, parents: rows.map((version) => version.id) })}
            />
          </>
        ) : (
          <EmptyState title={items.choose} icon={<KeyRound />} />
        )}
      </article>
      {draft && !stale && (
        <Editor
          view={view}
          groups={groups}
          draft={draft}
          close={() => setDraft(undefined)}
          done={(id) => {
            setDraft(undefined);
            setSelected(id);
          }}
        />
      )}
    </div>
  );
}
