import {
  resourceKinds,
  type LibraryResource,
  type LibraryResourceKind,
  type LibraryScope,
} from '@rezics/library-contract';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRightIcon, SearchIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { compareCollectionTitles } from '../collections/collection-comparison';
import {
  first,
  follow,
  kindNames,
  muted,
  Notice,
  Pages,
  resourceHref,
  useRead,
  type Navigate,
  type Position,
} from './common';
import type { Access } from './operations';

export type Search = Position & { query?: string; kind?: LibraryResourceKind };
type BrowseProps = {
  access: Access;
  scope: LibraryScope;
} & (
  | { search: Search; update: (search: Search) => void; navigate: Navigate; returning: string | null; choose?: never }
  | { choose: (repository: LibraryResource) => void }
);

export function Browse(props: BrowseProps) {
  const { access, scope, choose } = props;
  const [filter, setFilter] = useState<Search>(() => ({ ...first(), kind: 'repository' }));
  const list = 'search' in props ? props : undefined;
  const search = list?.search ?? filter;
  const update = list?.update ?? setFilter;
  const { trail: _trail, ...criteria } = search;
  const [text, setText] = useState(search.query ?? '');
  const [type, setType] = useState<LibraryResourceKind | ''>(search.kind ?? '');
  const label = choose ? m.library_resource_find_repository() : m.library_resource_search();
  const { result, status, retry } = useRead(access, {
    op: 'find',
    query: { ...criteria, scope, limit: choose ? 8 : 24 },
  });
  const page = result?.value;
  const results = useRef<HTMLDivElement>(null);
  const focus = useRef<string | null>(list?.returning ?? null);
  const moved = useRef(false);
  useEffect(() => {
    if (!page || (!focus.current && !moved.current)) return;
    const row = focus.current && results.current?.querySelector<HTMLElement>(`[data-resource="${focus.current}"]`);
    (row || results.current)?.focus();
    focus.current = null;
    moved.current = false;
  }, [page]);
  function move(position: Position, query = search.query, kind: Search['kind'] | '' = search.kind) {
    moved.current = true;
    focus.current = null;
    update({ ...position, ...(query ? { query } : {}), ...(kind ? { kind } : {}) });
  }
  function apply() {
    move(first(), text.trim(), type || '');
    if (search.query === (text.trim() || undefined) && !search.cursor && search.kind === (type || undefined)) retry();
  }
  const distinctions = compareCollectionTitles(
    (page?.items ?? []).map(({ name, id, description }) => ({ title: name, id, description })),
  );
  const rowStyle =
    'flex w-full min-w-0 items-center justify-between gap-4 rounded-md px-2 py-3 text-start hover:bg-muted focus-visible:outline-2';
  return (
    <div className="grid min-w-0 gap-3">
      <div role="search" aria-label={label} className="flex min-w-0 items-end gap-2">
        <Input
          className="ui-control min-w-0 flex-1"
          aria-label={label}
          type="search"
          placeholder={m.search_submit()}
          maxLength={120}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            apply();
          }}
        />
        {!choose && (
          <ChoiceField<LibraryResourceKind | ''>
            aria-label={m.library_column_type()}
            value={type}
            onValueChange={setType}
            wrap
            className="w-[39%] min-w-0 sm:w-44"
            items={[
              { value: '', label: m.library_types_all() },
              ...resourceKinds.map((value) => ({ value, label: kindNames[value]() })),
            ]}
          />
        )}
        <Button
          type="button"
          variant="outline"
          aria-label={m.search_submit()}
          className="ui-control max-sm:size-11 max-sm:px-0"
          onClick={apply}
        >
          <SearchIcon aria-hidden />
          <span className="hidden sm:inline">{m.search_submit()}</span>
        </Button>
      </div>
      <div ref={results} className="min-w-0 scroll-mt-24" tabIndex={-1} aria-label={label} role="region">
        {!page ? (
          <Notice status={status} retry={retry} {...(search.cursor ? { restart: () => move(first()) } : {})} />
        ) : (
          <>
            {!page.items.length && (
              <p role="status" className="py-4 text-sm text-muted-foreground">
                {page.next
                  ? m.library_resource_continue()
                  : search.query || search.cursor || search.kind
                    ? m.library_resource_no_results()
                    : m.library_resource_empty()}
              </p>
            )}
            <ul className="min-w-0 divide-y">
              {page.items.map((row) => {
                const distinction = distinctions.get(row.id);
                const destination = { scope, ref: { scope, resourceId: row.id } };
                const name = (
                  <>
                    <span className="grid min-w-0 gap-1">
                      <bdi className="font-semibold wrap-anywhere">{distinction?.label ?? row.name}</bdi>
                      <span className={muted}>
                        {kindNames[row.kind]()}
                        {row.tags?.slice(0, 3).map((tag) => (
                          <bdi key={tag}> · {tag}</bdi>
                        ))}
                      </span>
                    </span>
                    <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </>
                );
                return (
                  <li key={row.id}>
                    {choose ? (
                      <button type="button" className={rowStyle} onClick={() => choose(row)}>
                        {name}
                      </button>
                    ) : (
                      <a
                        data-resource={row.id}
                        className={rowStyle}
                        href={resourceHref(destination)}
                        onClick={(event) => follow(event, () => list?.navigate(destination))}
                      >
                        {name}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
            <Pages label={label} position={search} move={move} next={page.next} />
          </>
        )}
      </div>
    </div>
  );
}
