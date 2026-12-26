import { identityPeers } from '@rezics/ui/short-identifier';
import { ChoiceHint, searchPrefixes } from './references';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock3,
  Folder,
  FolderOpen,
  FolderPlus,
  GitMerge,
  Info,
  KeyRound,
  NotebookPen,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Entry, Kind, View } from '@rezics/vault';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRow } from '@rezics/ui/list-row';
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbSeparator } from '@rezics/ui/shadcn/breadcrumb';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Editor, type Draft } from './editor';
import { ItemDetails } from './entries';
import { folderCounts, folderPath, hasCode, inFolder, liveFolder } from './folders';
import { itemAddress, searchIndex, useItemList } from './item-list';
import { group, writable } from './model';
import { date, kinds } from './ui';
import { codes, items } from './messages';

export type Filter = 'all' | 'trash' | 'conflicts' | 'folders' | `folder:${string}`;

function match(rows: Entry[], filter: Filter, query: string, words: ReturnType<typeof searchIndex>) {
  if (filter === 'conflicts' && rows.length < 2) return;
  return rows.find((row) => {
    const { deleted, value } = row;
    if (filter !== 'conflicts' && (filter === 'trash') !== deleted) return false;
    if (filter === 'folders' && value.kind !== 'folder') return false;
    if (filter.startsWith('folder:') && filter.slice(7) !== value.folder) return false;
    return (
      !query || words(row).includes(query) || (filter === 'trash' && query.length >= 8 && row.item.startsWith(query))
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

function FolderTrail({ path, open }: { path: Entry[]; open: (id?: string) => void }) {
  const parent = path.at(-2);
  return (
    <Breadcrumb aria-label={items.folderLocation}>
      <BreadcrumbList className="gap-1">
        <BreadcrumbItem>
          <Button type="button" size="sm" variant="ghost" className="ui-control-sm px-1" onClick={() => open()}>
            <FolderOpen />
            {items.folders}
          </Button>
        </BreadcrumbItem>
        {parent && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0 max-w-[54%]">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ui-control-sm min-w-0 px-1"
                title={path
                  .slice(0, -1)
                  .map((row) => row.value.title)
                  .join(' / ')}
                onClick={() => open(parent.item)}
              >
                <span className="truncate">
                  {path.length > 2 && '… / '}
                  {parent.value.title}
                </span>
              </Button>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function Browse({
  view,
  profile,
  filter,
  title,
  openFolder,
  showCodes,
}: {
  view: View;
  profile: string;
  filter: Filter;
  title: string;
  openFolder: (id?: string) => void;
  showCodes: (id: string) => void;
}) {
  const list = useItemList(50);
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const origin = useRef<HTMLButtonElement>(null);
  const detail = useRef<HTMLElement>(null);
  const groups = useMemo(() => group(view.heads), [view.heads]);
  const words = useMemo(() => searchIndex(groups), [groups]);
  const counts = useMemo(() => folderCounts(groups), [groups]);
  const folder = filter.startsWith('folder:') ? filter.slice(7) : undefined;
  const index = filter === 'folders';
  const codeCount = useMemo(
    () => (folder ? view.heads.filter((row) => hasCode(row) && inFolder(groups, row, folder)).length : 0),
    [view.heads, groups, folder],
  );
  const rows = groups.get(selected);
  useEffect(() => {
    if (draft && !writable(view, profile, draft.item)) setDraft(undefined);
  }, [draft, view, profile]);
  const canAdd = writable(view, profile) && filter !== 'trash' && filter !== 'conflicts';
  const results = useMemo(() => {
    const matches: Entry[] = [];
    for (const versions of groups.values()) {
      const row = match(versions, filter, list.query, words);
      if (row) matches.push(row);
    }
    return matches.sort(
      (a, b) =>
        (folder ? Number(b.value.kind === 'folder') - Number(a.value.kind === 'folder') : 0) ||
        a.value.title.localeCompare(b.value.title) ||
        a.item.localeCompare(b.item),
    );
  }, [groups, filter, folder, list.query, words]);

  const repeated = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const { value } of results) {
      if (seen.has(value.title)) duplicates.add(value.title);
      seen.add(value.title);
    }
    return duplicates;
  }, [results]);

  const hints = useMemo(() => {
    const peers = identityPeers(
      results,
      (row) => row.item,
      (row) => {
        const directory = row.value.kind === 'folder' && !row.deleted && filter !== 'conflicts';
        const address = itemAddress(row.value);
        const path = folderPath(groups, row.value.folder)
          .map((part) => part.value.title)
          .join(' / ');
        return [
          row.value.title,
          (groups.get(row.item)?.length ?? 0) > 1,
          directory ? (counts.get(row.item) ?? 0) : row.value.username || address || kinds[row.value.kind],
          !directory && row.value.username && address,
          path,
          !directory && filter === 'trash' && row.moment && date(row.moment.recorded),
        ];
      },
    );
    return searchPrefixes([...peers.keys()]);
  }, [results, groups, counts, filter]);

  function create(kind: Kind) {
    setDraft({ item: crypto.randomUUID(), parents: [], value: { kind, title: '', folder } });
  }
  function follow(id: string) {
    if (liveFolder(groups.get(id))) openFolder(id);
    else setSelected(id);
  }
  useEffect(() => {
    if (selected) {
      detail.current?.scrollTo(0, 0);
      detail.current?.focus();
    }
  }, [selected]);

  const empty = list.query
    ? items.noResults
    : filter === 'trash'
      ? items.noTrash
      : filter === 'conflicts'
        ? items.noConflicts
        : index
          ? items.noFolders
          : folder
            ? items.folderEmpty
            : items.noItems;

  return (
    <div
      className={cn(
        'grid min-w-0 lg:h-full lg:min-h-0',
        !index && 'lg:grid-cols-[minmax(17rem,2fr)_minmax(20rem,3fr)]',
      )}
    >
      <section className={cn('min-w-0 lg:overflow-y-auto', !index && 'lg:border-r', rows && 'hidden lg:block')}>
        <div className={cn('sticky top-0 z-10 grid gap-3 bg-background px-4 pt-5 pb-3', index && 'sm:px-8 sm:pt-8')}>
          <p className="text-sm font-semibold text-muted-foreground">
            <bdi>{view.name}</bdi>
          </p>
          {folder && <FolderTrail path={folderPath(groups, folder)} open={openFolder} />}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1
              className={cn(
                'min-w-0 flex-1 text-xl font-bold tracking-tight',
                index && 'text-2xl sm:text-3xl',
                folder && 'basis-full',
              )}
            >
              {title}
            </h1>
            {folder && (
              <Button
                variant="outline"
                className={cn('ui-control mr-auto', !rows && 'lg:hidden')}
                title={items.folderDetails}
                aria-pressed={selected === folder}
                onClick={() => setSelected(folder)}
              >
                <Info />
                {items.folderDetails}
              </Button>
            )}
            {folder && codeCount > 0 && (
              <Button variant="outline" className="ui-control lg:hidden" onClick={() => showCodes(folder)}>
                <Clock3 />
                {codes.count(codeCount)}
              </Button>
            )}
            {canAdd && (
              <>
                {!index && (
                  <Button
                    size="icon"
                    variant="ghost"
                    title={items.newFolder}
                    aria-label={items.newFolder}
                    className={cn('ui-touch-target', folder && !rows && 'lg:hidden')}
                    onClick={() => create('folder')}
                  >
                    <FolderPlus />
                  </Button>
                )}
                <Button
                  className={cn('ui-control', folder && !rows && 'lg:hidden')}
                  onClick={() => create(index ? 'folder' : 'login')}
                >
                  <Plus />
                  {index ? items.newFolder : items.new}
                </Button>
              </>
            )}
          </div>
          {list.input(
            items.search,
            index ? items.searchFolders : filter === 'trash' ? 'Search trash or enter an item ID' : items.searchHint,
            () => setSelected(''),
          )}
        </div>
        {results.length ? (
          <>
            <ul className={cn('grid gap-1 px-2 pb-4', index && 'gap-2 sm:grid-cols-2 sm:px-7 xl:grid-cols-3')}>
              {list.slice(results).map((row) => {
                const versions = groups.get(row.item)!;
                const conflict = versions.length > 1;
                const directory = row.value.kind === 'folder' && !row.deleted && filter !== 'conflicts';
                const Icon = icon(row.value.kind, conflict);
                const similar = repeated.has(row.value.title);
                const address = itemAddress(row.value);
                const path =
                  index || similar || filter === 'trash'
                    ? folderPath(groups, row.value.folder)
                        .map((e) => e.value.title)
                        .join(' / ')
                    : '';
                return (
                  <ListRow key={row.item} forceOverlay={row.item === selected} className="min-w-0">
                    <Button
                      variant="ghost"
                      className="list-row-overlay h-auto w-full min-w-0 justify-start gap-3 rounded-lg p-3 text-left"
                      aria-current={row.item === selected}
                      onClick={(event) => {
                        if (directory) return openFolder(row.item);
                        origin.current = event.currentTarget;
                        setSelected(row.item);
                      }}
                    >
                      <span
                        className={cn(
                          'grid size-10 shrink-0 place-items-center rounded-xl bg-muted',
                          directory && 'bg-brand/10 text-brand',
                        )}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 wrap-anywhere whitespace-normal">
                        <bdi className="font-semibold">{row.value.title}</bdi>{' '}
                        {hints.has(row.item) && <ChoiceHint item={hints.get(row.item)} />}
                        <span className="block text-xs text-muted-foreground">
                          {conflict && <strong>{items.conflicts} · </strong>}
                          {directory ? (
                            [items.count(counts.get(row.item) ?? 0), path].filter(Boolean).join(' · ')
                          ) : (
                            <>
                              <bdi>{row.value.username || address || kinds[row.value.kind]}</bdi>
                              {(similar || filter === 'trash') &&
                                row.value.username &&
                                address &&
                                address !== row.value.title && <bdi className="block">{address}</bdi>}
                              {path && <bdi className="block">{path}</bdi>}
                              {filter === 'trash' && row.moment && (
                                <span className="block">{date(row.moment.recorded)}</span>
                              )}
                            </>
                          )}
                        </span>
                      </span>
                      {directory && <ChevronRight className="text-muted-foreground" />}
                      {row.value.otp && row.value.kind !== 'totp' && (
                        <Clock3 className="text-muted-foreground" aria-label={items.otp} />
                      )}
                    </Button>
                  </ListRow>
                );
              })}
            </ul>
            {list.controls(results.length)}
          </>
        ) : (
          <EmptyState
            title={empty}
            density={index ? 'page' : 'compact'}
            description={index && !list.query && canAdd ? items.organize : undefined}
            icon={index || folder ? <FolderOpen /> : filter === 'trash' ? <Trash2 /> : undefined}
            actions={
              list.query && (
                <Button variant="outline" onClick={list.clear}>
                  {items.clear}
                </Button>
              )
            }
          />
        )}
      </section>
      {!index && (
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
                className="ui-control mb-5 lg:hidden"
                onClick={() => {
                  setSelected('');
                  requestAnimationFrame(() => {
                    if (origin.current?.isConnected) {
                      origin.current.focus({ preventScroll: true });
                      origin.current.scrollIntoView({ block: 'center' });
                    } else list.search.current?.focus();
                  });
                }}
              >
                <ArrowLeft />
                {items.back}
              </Button>
              <ItemDetails
                key={selected}
                view={view}
                profile={profile}
                groups={groups}
                versions={rows}
                follow={follow}
                edit={setDraft}
              />
            </>
          ) : folder ? (
            <section className="w-full max-w-md self-start pt-6">
              <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-brand/10 text-brand">
                <FolderOpen />
              </span>
              <div className="text-sm text-muted-foreground">{view.name}</div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight wrap-anywhere">
                <bdi>{title}</bdi>
              </h2>
              <div className="mt-6 divide-y border-y">
                <Button
                  className="h-auto w-full justify-start gap-3 rounded-none px-1 py-4"
                  variant="ghost"
                  aria-label={items.folderDetails}
                  onClick={() => setSelected(folder)}
                >
                  <Info />
                  {items.folderDetails}
                  <span className="ml-auto text-muted-foreground">{items.count(counts.get(folder) ?? 0)}</span>
                  <ChevronRight />
                </Button>
                <Button
                  className="h-auto w-full justify-start gap-3 rounded-none px-1 py-4"
                  variant="ghost"
                  onClick={() => showCodes(folder)}
                >
                  <Clock3 />
                  {items.otp}
                  <span className="ml-auto text-muted-foreground">{codes.count(codeCount)}</span>
                  <ChevronRight />
                </Button>
              </div>
              {canAdd && (
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => create('folder')}>
                    <FolderPlus />
                    {items.newFolder}
                  </Button>
                  <Button variant="outline" onClick={() => create('login')}>
                    <Plus />
                    {items.new}
                  </Button>
                </div>
              )}
            </section>
          ) : (
            <EmptyState title={items.choose} icon={<KeyRound />} />
          )}
        </article>
      )}
      {draft && writable(view, profile, draft.item) && (
        <Editor
          view={view}
          groups={groups}
          draft={draft}
          close={() => setDraft(undefined)}
          done={(id) => {
            setDraft(undefined);
            if (!draft.parents.length && draft.value.kind === 'folder') openFolder(id);
            else if (id === selected) {
              requestAnimationFrame(() => {
                detail.current?.scrollTo(0, 0);
                detail.current?.focus();
                detail.current?.scrollIntoView({ block: 'nearest' });
              });
            } else setSelected(id);
          }}
        />
      )}
    </div>
  );
}
