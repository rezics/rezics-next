import { identityPeers } from '@rezics/ui/short-identifier';
import { ChoiceHint, Reference, searchPrefixes, tagNames } from './references';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock3,
  Folder,
  FolderOpen,
  FolderPlus,
  GitMerge,
  KeyRound,
  ListFilter,
  NotebookPen,
  Pencil,
  Plus,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import type { Content, LabelKind, LibraryFilter, Scope, View } from '@rezics/vault';
import { folderPath, liveItem, type Label, type OrganizationView } from '@rezics/vault/view';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListToolbar } from '@rezics/ui/toolbar';
import { ListRow } from '@rezics/ui/list-row';
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbSeparator } from '@rezics/ui/shadcn/breadcrumb';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Editor, type Draft } from './editor';
import { ItemDetails } from './item-details';
import { browse, hasCode, inFolder, location, pageFor, type Filter, type Library } from './folders';
import { itemAddress, useItemList, useItemOrder, websiteHost } from './item-list';
import { writable } from './model';
import { date, kinds } from './ui';
import { codes, items } from './messages';
import { Category, describeFilter, LabelEditor, OrganizeShortcut, Placement, type ItemChoice } from './organization';

export type { Filter };
const newLabel = { folder: items.newFolder, tag: 'New tag', filter: 'New saved filter' };
const labelTitles = { folder: items.folders, tag: items.tags, filter: 'Saved filters' };
const labelIcons = { folder: Folder, tag: Tag, filter: ListFilter };

function pathFor(org: OrganizationView, item: string) {
  return folderPath(org, org.places.get(item)?.folder)
    .map((p) => p.title)
    .join(' / ');
}

function placement(lib: Library, item: string): ItemChoice {
  return { personal: pathFor(lib.personal, item), shared: pathFor(lib.shared, item) };
}

function itemSummary(value: Content) {
  const host = websiteHost(value);
  return {
    primary: value.username || itemAddress(value) || kinds[value.kind],
    secondary: value.username && host && host !== value.title ? host : '',
  };
}

function icon(kind: Content['kind']) {
  if (kind === 'totp') return Clock3;
  if (kind === 'note') return NotebookPen;
  return KeyRound;
}

function Trail({ path, kind, open }: { path: Label[]; kind: LabelKind; open: (id?: string) => void }) {
  const parent = path.at(-2);
  const Icon = labelIcons[kind];
  return (
    <Breadcrumb aria-label={labelTitles[kind]}>
      <BreadcrumbList className="gap-1">
        <BreadcrumbItem>
          <Button type="button" size="sm" variant="ghost" className="ui-control-sm px-1" onClick={() => open()}>
            <Icon />
            {labelTitles[kind]}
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
                  .map((p) => p.title)
                  .join(' / ')}
                onClick={() => open(parent.item)}
              >
                <span className="truncate">
                  {path.length > 2 && '… / '}
                  {parent.title}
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
  lib,
  navigate,
  showCodes,
}: {
  view: View;
  profile: string;
  filter: Filter;
  title: string;
  lib: Library;
  navigate: (filter: Filter) => void;
  showCodes: (id: string, scope: Scope) => void;
}) {
  const list = useItemList(50);
  const { direction, sortMenu } = useItemOrder(list.first);
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [editing, edit] = useState<{ kind: LabelKind; label?: Label }>();
  const [category, changeCategory] = useState<LibraryFilter['category']>('all');
  const rowId = useId();
  const origin = useRef<HTMLButtonElement>(null);
  const detail = useRef<HTMLElement>(null);
  const { groups, personal } = lib;
  const { scope, index, label } = location(lib, filter);
  const org = lib[scope];
  const tags = useMemo(() => tagNames(org), [org]);
  const folder = label?.type === 'folder' ? label.item : undefined;
  const codeCount = useMemo(
    () => (folder ? view.heads.filter((row) => hasCode(row) && inFolder(org, row, folder)).length : 0),
    [view.heads, org, folder],
  );
  const rows = groups.get(selected);
  useEffect(() => {
    if (draft && !writable(view, profile, draft.item)) setDraft(undefined);
  }, [draft, view, profile]);
  const canAdd = writable(view, profile) && (filter === 'all' || !!folder);
  const canOrganize = scope === 'personal' || writable(view, profile);
  const { results, counts, matchedPrefixes } = useMemo(
    () => browse(lib, filter, category, list.query, direction),
    [lib, filter, category, list.query, direction],
  );
  const { choices, hints } = useMemo(() => {
    // Compare the whole result before paging, including ties across a page boundary.
    const entries = results.filter((row) => row.entry);
    const repeated = identityPeers(
      entries,
      (row) => row.item,
      (row) => [row.title],
    );
    const choices = new Map<string, ItemChoice>();
    const peers = identityPeers(
      entries.filter(({ item }) => repeated.has(item)),
      (row) => row.item,
      ({ item, title, entry }) => {
        const value = entry!.value;
        const { primary, secondary } = itemSummary(value);
        const choice = placement(lib, item);
        choices.set(item, choice);
        return [
          title,
          lib.conflicts.has(item),
          primary,
          secondary,
          choice.personal,
          choice.shared,
          value.account && kinds[value.kind],
          filter === 'trash' && entry!.moment && date(entry!.moment.recorded),
        ];
      },
    );
    const hints = new Map<string, string>();
    if (peers.size || matchedPrefixes.size) {
      // A different title can share the prefix. Never shorten what the user entered.
      const prefixes = searchPrefixes(entries.map(({ item }) => item));
      for (const item of peers.keys()) hints.set(item, prefixes.get(item)!);
      for (const [item, prefix] of matchedPrefixes) {
        const hint = prefixes.get(item)!;
        hints.set(item, prefix.length > hint.length ? prefix : hint);
      }
    }
    return { choices, hints };
  }, [results, lib, filter, matchedPrefixes]);
  function choiceFor(item: string) {
    const choice = choices.get(item);
    const hint = hints.get(item);
    if (hint) return { ...(choice ?? placement(lib, item)), hint };
    if (choice) return choice;
    if (list.query || filter === 'trash' || (filter === 'all' && personal.places.get(item)?.folder))
      return placement(lib, item);
  }
  useEffect(() => {
    if (selected) {
      detail.current?.scrollTo(0, 0);
      detail.current?.focus();
    }
  }, [selected]);
  const empty =
    list.query || category !== 'all' || label?.filter
      ? items.noResults
      : filter === 'trash'
        ? items.noTrash
        : filter === 'conflicts'
          ? items.noConflicts
          : filter === 'favorites'
            ? 'No favorites yet'
            : index
              ? 'No ' + labelTitles[index].toLowerCase() + ' yet'
              : folder
                ? items.folderEmpty
                : label
                  ? 'No items with this tag'
                  : items.noItems;
  const EmptyIcon = index ? labelIcons[index] : folder ? FolderOpen : filter === 'trash' ? Trash2 : undefined;
  const labelConflict = label && (label.versions || org.places.get(label.item)?.conflict);
  const createItem = () =>
    setDraft({
      item: crypto.randomUUID(),
      parents: [],
      value: { kind: 'login', title: '' },
      initialFolder: folder ? { scope, id: folder } : undefined,
    });
  const editLabel = label && canOrganize && (
    <Button variant="outline" className="ui-control" onClick={() => edit({ kind: label.type, label })}>
      <Pencil />
      {labelConflict ? 'Repair' : 'Edit ' + (label.type === 'filter' ? 'filter' : label.type)}
    </Button>
  );
  const openCodes = folder && !!codeCount && (
    <Button variant="outline" className="ui-control" onClick={() => showCodes(folder, scope)}>
      <Clock3 />
      {codes.count(codeCount)}
    </Button>
  );
  const newFolder = (filter === 'all' || !!folder) && canOrganize && (
    <Button
      size="icon"
      variant="ghost"
      aria-label={items.newFolder}
      title={items.newFolder}
      className="ui-touch-target"
      onClick={() => edit({ kind: 'folder' })}
    >
      <FolderPlus />
    </Button>
  );
  const newItem = canAdd && (
    <Button className="ui-control" onClick={createItem}>
      <Plus />
      {items.new}
    </Button>
  );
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
            {label && (scope === 'personal' ? ' · Personal' : ' · Shared')}
            {label && lib.labels[scope].has(label.item) && (
              <>
                {' '}
                · <Reference label={items.id} value={label.item} peers={[...lib[scope].labels.keys()]} />
              </>
            )}
          </p>
          {label && (
            <Trail
              path={folderPath(org, folder)}
              kind={label.type}
              open={(id) => navigate(pageFor(label.type, scope, id))}
            />
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1
              data-library-title
              tabIndex={-1}
              className={cn(
                'min-w-0 flex-1 text-xl font-bold tracking-tight',
                index && 'text-2xl sm:text-3xl',
                label && 'lg:basis-full',
              )}
            >
              {title}
            </h1>
            {label && !labelConflict && canOrganize && (
              <Button
                variant="ghost"
                size="icon"
                className="ui-touch-target lg:hidden"
                aria-label={'Edit ' + label.type}
                onClick={() => edit({ kind: label.type, label })}
              >
                <Pencil />
              </Button>
            )}
            {index && canOrganize && (
              <Button className="ui-control" onClick={() => edit({ kind: index })}>
                <Plus />
                {newLabel[index]}
              </Button>
            )}
            {!index && (
              <div className={cn('flex flex-wrap gap-2', label && 'basis-full', label && !rows && 'lg:hidden')}>
                {editLabel && <span className="hidden lg:block">{editLabel}</span>}
                {openCodes}
                {newFolder}
                {newItem}
              </div>
            )}
          </div>
          {label?.filter && <p className="text-sm text-muted-foreground">{describeFilter(label.filter, tags)}</p>}
          {label && labelConflict && (
            <p role="alert" className="text-sm font-semibold">
              {label.versions ? 'Conflicting edits' : 'Location conflict'}
              {canOrganize && (
                <Button variant="link" className="lg:hidden" onClick={() => edit({ kind: label.type, label })}>
                  Repair
                </Button>
              )}
            </p>
          )}
          {index && index !== 'filter' && (
            <div className="flex gap-2">
              {(['personal', 'shared'] as const).map((mode) => (
                <Button
                  key={mode}
                  variant={scope === mode ? 'secondary' : 'ghost'}
                  className="ui-control"
                  aria-pressed={scope === mode}
                  onClick={() => navigate(pageFor(index, mode))}
                >
                  {mode === 'personal' ? 'Personal' : 'Shared'}
                </Button>
              ))}
            </div>
          )}
          <ListToolbar
            label={title}
            className="gap-y-2"
            filters={
              <>
                <div className="min-w-0 flex-[1_1_18rem] lg:basis-64">
                  {list.input(
                    items.search,
                    index
                      ? 'Search ' + labelTitles[index].toLowerCase()
                      : filter === 'trash'
                        ? 'Search trash or enter an item ID'
                        : items.searchHint,
                    () => setSelected(''),
                  )}
                </div>
                {filter === 'all' && (
                  <div className="flex min-w-0 flex-[1_1_6.5rem]">
                    <Category
                      value={category}
                      change={(category) => {
                        changeCategory(category);
                        setSelected('');
                        list.first();
                      }}
                    />
                  </div>
                )}
              </>
            }
            sort={sortMenu('Sort items', results.length)}
            actions={
              filter === 'all' && (
                <Button
                  variant="ghost"
                  className="ui-control px-2 @max-[22rem]/toolbar:px-1"
                  onClick={() => edit({ kind: 'filter' })}
                >
                  <ListFilter className="@max-[22rem]/toolbar:hidden" />
                  Save filter
                </Button>
              )
            }
          />
          {matchedPrefixes.size > 1 && (
            <p role="status" className="text-sm text-muted-foreground">
              {matchedPrefixes.size.toLocaleString()} IDs match. Type more characters.
            </p>
          )}
        </div>
        {results.length ? (
          <>
            <ul className={cn('grid gap-1 px-2 pb-4', index && 'gap-2 sm:grid-cols-2 sm:px-7 xl:grid-cols-3')}>
              {list.slice(results).map(({ item, title, label, entry, scope, count }, position) => {
                const conflict = label
                  ? !!(label.versions || lib[scope].places.get(item)?.conflict)
                  : lib.conflicts.has(item);
                const Icon = conflict ? GitMerge : label ? labelIcons[label.type] : icon(entry!.value.kind);
                const choice = entry && choiceFor(item);
                const summary = entry && itemSummary(entry.value);
                const path = index && label ? pathFor(lib[scope], item) : '';
                const description = rowId + '-' + position;
                const linked = lib.children.get(item);
                return (
                  <ListRow key={scope + item} forceOverlay={item === selected} className="flex min-w-0 items-center">
                    <Button
                      variant="ghost"
                      id={description}
                      className="list-row-overlay h-auto min-w-0 flex-1 justify-start gap-3 rounded-lg px-3 py-2.5 text-left"
                      aria-current={item === selected}
                      onClick={(event) => {
                        if (label) return navigate(pageFor(label.type, scope, item));
                        origin.current = event.currentTarget;
                        setSelected(item);
                      }}
                    >
                      <span
                        className={cn(
                          'grid size-10 shrink-0 place-items-center rounded-xl bg-muted',
                          label && 'bg-brand/10 text-brand',
                        )}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 wrap-anywhere whitespace-normal">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <bdi className="font-semibold">{title}</bdi>
                          {label && lib.labels[scope].has(item) ? (
                            <bdi className="font-mono text-xs text-muted-foreground">
                              {' '}
                              · {lib.labels[scope].get(item)}
                            </bdi>
                          ) : (
                            choice?.hint && <ChoiceHint item={choice.hint} />
                          )}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {conflict && (
                            <strong>
                              {!label && groups.get(item)!.length > 1
                                ? items.conflicts
                                : label?.versions
                                  ? 'Conflicting edits'
                                  : 'Location conflict'}{' '}
                              ·{' '}
                            </strong>
                          )}
                          {label &&
                            (filter === 'conflicts'
                              ? scope === 'shared'
                                ? 'Shared'
                                : 'Personal'
                              : label.filter
                                ? describeFilter(label.filter, tags)
                                : [items.count(count ?? 0), path].filter(Boolean).join(' · '))}
                          {entry && summary && (
                            <>
                              <bdi>{summary.primary}</bdi>
                              {choice && summary.secondary && <bdi className="block">{summary.secondary}</bdi>}
                              {entry.value.account && <span className="block">{kinds[entry.value.kind]}</span>}
                              {linked && (
                                <span className="block">
                                  Sign-in methods ·{' '}
                                  {[...new Set(linked.map((child) => kinds[child.value.kind]))].join(' · ')}
                                </span>
                              )}
                              {choice && <Placement choice={choice} />}
                              {filter === 'trash' && entry.moment && (
                                <span className="block">{date(entry.moment.recorded)}</span>
                              )}
                            </>
                          )}
                        </span>
                      </span>
                      {label && <ChevronRight className="text-muted-foreground" />}
                      {entry && personal.places.get(item)?.favorite && (
                        <Star className="fill-current text-muted-foreground" aria-label="Favorite" />
                      )}
                      {entry?.value.otp && entry.value.kind !== 'totp' && (
                        <Clock3 className="text-muted-foreground" aria-label={items.otp} />
                      )}
                    </Button>
                    {filter === 'all' && entry && liveItem(entry) && groups.get(item)?.length === 1 && (
                      <OrganizeShortcut
                        key={view.directory.id}
                        view={view}
                        row={entry}
                        describedBy={description}
                        choice={choice}
                      />
                    )}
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
            description={
              filter === 'all' && category !== 'all'
                ? 'Choose All types to include other item types.'
                : list.query
                  ? undefined
                  : filter === 'favorites'
                    ? 'Choose Organize on an item to mark it as a favorite.'
                    : index && !canOrganize
                      ? 'A vault editor can add shared folders and tags.'
                      : index === 'folder'
                        ? items.organize
                        : undefined
            }
            icon={EmptyIcon && <EmptyIcon />}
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
                choice={choiceFor(selected)}
                follow={setSelected}
                edit={setDraft}
              />
            </>
          ) : label ? (
            <section className="w-full max-w-md self-start pt-6">
              <div className="text-sm text-muted-foreground">
                {scope === 'personal' ? 'Personal' : 'Shared'} · {labelTitles[label.type]}
              </div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight wrap-anywhere">
                <bdi>{title}</bdi>
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {items.count(label.filter ? results.length : (counts.get(label.item) ?? 0))}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {editLabel}
                {openCodes}
                {newFolder}
                {newItem}
              </div>
            </section>
          ) : (
            <EmptyState title={items.choose} icon={<KeyRound />} />
          )}
        </article>
      )}
      {editing && canOrganize && (
        <LabelEditor
          view={view}
          scope={scope}
          kind={editing.kind}
          label={editing.label}
          parent={editing.label ? undefined : folder}
          initial={{ category, query: list.query }}
          close={() => edit(undefined)}
          done={(id) => {
            edit(undefined);
            navigate(pageFor(editing.kind, scope, id));
          }}
        />
      )}
      {draft && writable(view, profile, draft.item) && (
        <Editor
          view={view}
          groups={groups}
          draft={draft}
          close={() => setDraft(undefined)}
          done={(id) => {
            setDraft(undefined);
            if (id === selected)
              requestAnimationFrame(() => {
                detail.current?.scrollTo(0, 0);
                detail.current?.focus();
                detail.current?.scrollIntoView({ block: 'nearest' });
              });
            else setSelected(id);
          }}
        />
      )}
    </div>
  );
}
