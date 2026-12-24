import { Button } from '@rezics/ui/shadcn/button';
import { InputGroup, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Menu } from '@rezics/ui/menu';
import { ChevronDown, Globe, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { canEnterHeaderSearch } from './keyboard';
import type { ListSearch } from './types';

export function ListSearchField({
  list,
  current,
  openGlobal,
}: {
  list: ListSearch;
  current(): boolean;
  openGlobal(): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(list.query);
  const clear = list.clearLabel ?? m.header_search_clear();
  const global = m.header_search_global();
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      const field = input.current;
      if (!field || !canEnterHeaderSearch(event, field, field) || !current()) return;
      event.preventDefault();
      field.select();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [current]);
  return (
    <form
      data-header-search
      data-list-search
      role="search"
      aria-label={list.label}
      className="ui-touch-target @container/list-search flex min-h-10 min-w-0 items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (!list.disabled && current()) list.onSubmit(draft.trim());
      }}
    >
      <InputGroup className="min-w-0 px-1 @max-[15rem]/list-search:px-0.5">
        <Menu
          closeOnNavigation
          title={m.search_submit()}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="max-w-[42%] gap-1 px-1.5 @max-[15rem]/list-search:max-w-[31%] @max-[15rem]/list-search:gap-0.5 @max-[15rem]/list-search:px-0.5"
              disabled={list.disabled}
              title={list.label}
            >
              <span className="truncate">{list.scopeLabel ?? list.label}</span>
              <ChevronDown aria-hidden="true" className="@max-[15rem]/list-search:size-3" />
            </Button>
          }
          entries={[
            {
              type: 'item',
              label: list.label,
              current: true,
              icon: <Search />,
              onSelect: () => input.current?.focus(),
            },
            {
              type: 'item',
              label: global,
              icon: <Globe />,
              onSelect: () => {
                if (!list.disabled && current()) openGlobal();
              },
            },
          ]}
        />
        <InputGroupInput
          ref={input}
          type="search"
          autoComplete="off"
          spellCheck={list.spellCheck}
          disabled={list.disabled}
          aria-label={list.label}
          aria-keyshortcuts="Control+k Meta+k"
          placeholder={list.placeholder ?? m.search_submit()}
          maxLength={list.maxLength}
          className="min-w-0 px-1 text-ellipsis focus:text-clip @max-[15rem]/list-search:px-0.5 [&::-webkit-search-cancel-button]:hidden"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              setDraft(list.query);
              event.currentTarget.blur();
            }
          }}
        />
        {(draft || list.query) && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={list.disabled}
            aria-label={clear}
            title={clear}
            onClick={() => {
              if (!current()) return;
              setDraft('');
              input.current?.focus();
              if (list.query) list.onSubmit('');
            }}
          >
            <X />
          </Button>
        )}
        <Button
          type="submit"
          disabled={list.disabled}
          variant="ghost"
          size="icon-sm"
          aria-label={list.label}
          title={list.label}
        >
          <Search />
        </Button>
      </InputGroup>
    </form>
  );
}
