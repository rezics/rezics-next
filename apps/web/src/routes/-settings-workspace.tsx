import { useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ChevronRight } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import type { HeaderSearchPreset } from '../search/header-search/types';
import { matchingSections } from '../settings/section-finder';
import { SettingsPageView } from '../settings/settings-page';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { WorkspaceSectionButton } from '../shell/workspace-section';

type SettingsWorkspaceProps = ComponentProps<NonNullable<ComponentProps<typeof SettingsPageView>['Workspace']>>;

/** The guarded route and connected examples use one shell placement and the same private finder. */
export function SettingsWorkspacePage(props: Omit<ComponentProps<typeof SettingsPageView>, 'Workspace'>) {
  return <SettingsPageView {...props} Workspace={SettingsWorkspace} />;
}

function SettingsWorkspace({ current, children, sections, scope, isCurrent, onSelect }: SettingsWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [field, setField] = useState<HTMLInputElement | null>(null);
  const [revision, reset] = useState(0);
  const returnScroll = useRef<{ section: string; top: number } | null>(null);
  const results = useRef<HTMLElement>(null);
  const label = m.rwsettingsearch_label();
  const preset = useMemo<HeaderSearchPreset>(
    () => ({
      isCurrent,
      list: {
        label,
        placeholder: m.search_placeholder(),
        clearLabel: m.rwsettingsearch_clear(),
        query: '',
        draftKey: JSON.stringify([current, revision]),
        maxLength: 128,
        onDraftChange(text, input) {
          setField(input);
          const draft = input ? text.trim() : '';
          if (draft) returnScroll.current ??= { section: current, top: window.scrollY };
          setQuery(draft);
        },
        onSubmit(text) {
          if (text) results.current?.querySelector('a')?.click();
        },
      },
    }),
    [current, revision, label, isCurrent],
  );
  useRegisterHeaderSearchPreset(preset);
  const searching = Boolean(query);
  // An abandoned lookup must leave the reader on the same watch or editor row.
  useLayoutEffect(() => {
    if (searching) {
      results.current?.scrollIntoView({ block: 'start' });
    } else {
      if (returnScroll.current?.section === current && window.scrollY === 0)
        window.scrollTo(0, returnScroll.current.top);
      returnScroll.current = null;
    }
  }, [current, searching]);
  useLayoutEffect(() => {
    if (!field || !searching) return;
    function focusFirst(event: KeyboardEvent) {
      const first = results.current?.querySelector('a');
      if (event.key !== 'ArrowDown' || event.isComposing || !first) return;
      event.preventDefault();
      first.focus();
    }
    field.addEventListener('keydown', focusFirst);
    return () => field.removeEventListener('keydown', focusFirst);
  }, [field, searching]);
  const matches = matchingSections(sections, query, scope);
  return (
    <>
      <ShellContextNavigation workspace label={m.settings_sections_label()}>
        {children}
      </ShellContextNavigation>
      <WorkspaceSectionButton label={m.settings_sections_label()} current={current} />
      {searching && (
        <nav
          aria-label={label}
          ref={results}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            reset((value) => value + 1);
            field?.focus();
          }}
          className="order-first mt-14 mb-3 basis-full scroll-mt-44 rounded-xl border p-2 text-sm"
        >
          <p role="status" className="px-2 py-1 text-muted-foreground">
            {matches.size ? m.rwsettingsearch_count({ count: matches.size }) : m.rwsettingsearch_none()}
          </p>
          {sections
            .filter(({ id }) => matches.has(id))
            .map(({ id, label }) => (
              <a
                key={id}
                href={'#' + id}
                onClick={(event) => {
                  onSelect(id, event);
                  if (event.defaultPrevented) {
                    returnScroll.current = null;
                    reset((value) => value + 1);
                  }
                }}
                className="flex min-h-11 flex-wrap items-center gap-x-3 rounded-md px-2 py-2 font-medium wrap-anywhere hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                {label}
                {matches.get(id) && <span className="font-normal text-muted-foreground">{matches.get(id)}</span>}
                <ChevronRight aria-hidden className="ms-auto size-4 text-muted-foreground rtl:rotate-180" />
              </a>
            ))}
        </nav>
      )}
    </>
  );
}
