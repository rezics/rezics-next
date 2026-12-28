import { type ReactNode, useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { CalendarDays, ChevronDown, Hash, ListChecks, Pin, Rows3, Trash2 } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { productName } from '../shell/product-navigation';
import { MemoTagChoices } from './memo-tag-choices';
import { memoViewCopy } from './memo-views-copy';
import type { MemoCriteria } from './memo-return';
import type { MemoOperations } from './memo-workspace';

export type MemoSection = 'recent' | 'journal' | 'tasks' | 'pinned' | 'trash' | 'results';

export function memoSections() {
  return {
    recent: m.knowledge_memo_recent(),
    journal: m.notes_daily_journal(),
    tasks: memoViewCopy().tasks,
    pinned: m.notes_workspace_pinned(),
    trash: m.knowledge_memo_trash(),
    results: m.notes_workspace_results(),
  };
}

export type MemoDestination = Exclude<MemoSection, 'results'> | MemoCriteria;

export function MemoNavigation({
  operations,
  section,
  taskDraft,
  choose,
  locked,
  destinations,
  views,
  revision,
}: {
  operations: MemoOperations;
  section: MemoSection;
  taskDraft: boolean;
  choose: (destination: MemoDestination) => void;
  locked: boolean;
  destinations: ReactNode;
  views?: ReactNode;
  revision: number;
}) {
  const searchable = operations.can('search');
  const labels = memoSections();
  const items = [
    ['recent', Rows3, true],
    ['journal', CalendarDays, searchable],
    ['tasks', ListChecks, searchable && operations.can('read')],
    ['pinned', Pin, searchable],
  ] as const;
  return (
    <ShellContextNavigation workspace label={productName('notes', getLocale())}>
      <SidebarMenu>
        {items.map(
          ([place, Icon, visible]) =>
            visible && (
              <SidebarMenuItem key={place}>
                <button
                  type="button"
                  aria-current={section === place ? 'location' : undefined}
                  className={shellNavigationLinkClass + ' w-full text-start disabled:opacity-50'}
                  disabled={locked}
                  onClick={() => choose(place)}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  {labels[place]}
                  {place === 'tasks' && taskDraft && (
                    <span className="ms-auto text-xs text-muted-foreground">{m.knowledge_workspace_unsaved()}</span>
                  )}
                </button>
              </SidebarMenuItem>
            ),
        )}
      </SidebarMenu>
      <div className="my-3 grid min-w-0 gap-1 border-y border-sidebar-border py-3 [&_svg]:size-4 [&_svg]:shrink-0">
        {destinations}
      </div>
      {views}
      {searchable && <TagDirectory operations={operations} locked={locked} choose={choose} revision={revision} />}
      <button
        type="button"
        className={shellNavigationLinkClass + ' w-full text-start disabled:opacity-50'}
        aria-current={section === 'trash' ? 'location' : undefined}
        disabled={locked}
        onClick={() => choose('trash')}
      >
        <Trash2 aria-hidden className="size-4 shrink-0" />
        {labels.trash}
      </button>
    </ShellContextNavigation>
  );
}

function TagDirectory({
  operations,
  locked,
  choose,
  revision,
}: {
  operations: MemoOperations;
  locked: boolean;
  choose: (destination: MemoDestination) => void;
  revision: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [prefix, setPrefix] = useState('');
  return (
    <div className="min-w-0">
      <button
        type="button"
        className={shellNavigationLinkClass + ' w-full text-start'}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <Hash aria-hidden className="size-4 shrink-0" />
        {m.notes_workspace_tags()}
        <ChevronDown aria-hidden className={'ms-auto size-4 shrink-0 ' + (expanded ? 'rotate-180' : '')} />
      </button>
      {expanded && (
        <div className="min-w-0 space-y-2 p-2">
          <Input
            type="search"
            className="ui-touch-target bg-background"
            autoComplete="off"
            maxLength={96}
            value={prefix}
            onChange={(event) => setPrefix(event.currentTarget.value)}
            aria-label={m.notes_tag_prefix()}
            placeholder={m.notes_tag_prefix()}
          />
          <fieldset disabled={locked} className="min-w-0">
            <MemoTagChoices key={revision} reader={operations} input={prefix} choose={(tag) => choose({ tag })} />
          </fieldset>
        </div>
      )}
    </div>
  );
}
