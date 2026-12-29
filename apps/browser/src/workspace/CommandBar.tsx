import { Button } from '@rezics/ui/shadcn/button';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { ArrowUpRight, Globe2, Search, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { siteUrl, type Run } from './library';
import { assignWorkspaceTab, sameWorkspaceTab } from './tabMembership';

export type Command = {
  title: string;
  detail?: string;
  matchDetail?: (needle: string) => string | undefined;
  effect?: string;
  address?: string;
  tab?: chrome.tabs.Tab;
  icon: LucideIcon | React.ComponentType<{ className?: string }>;
  action: () => void;
};

export function matchingCommands(commands: Command[], needle: string) {
  return commands.flatMap((command) => {
    if (!needle || command.title.toLowerCase().includes(needle)) return [command];
    const detail = command.matchDetail?.(needle);
    if (detail) return [{ ...command, detail }];
    return [command.title, command.detail, command.address].join(' ').toLowerCase().includes(needle) ? [command] : [];
  });
}

export function CommandBar({
  spaceId,
  commands,
  run,
  ask,
}: {
  spaceId: string;
  commands: Command[];
  run: Run;
  ask?: (question: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState<number | 'web' | chrome.tabs.Tab | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const value = query.trim();
  const commandOnly = value.startsWith('>');
  const asking = ask && /^>\s*ask(?:\s|$)/i.test(value);
  const question = asking ? value.replace(/^>\s*ask\s*/i, '') : value;
  const reader =
    ask && (!commandOnly || asking)
      ? {
          title: 'Ask REZICS',
          detail: question || 'Choose tabs and review before sending',
          icon: Sparkles,
          action: () => ask(question),
        }
      : undefined;
  const needle = (commandOnly ? value.slice(1) : value).trim().toLowerCase();
  const choices: Command[] = asking && reader ? [reader] : matchingCommands(commands, needle);
  // Only a local match can be activated by Enter before the user picks a result.
  const localCount = choices.length;
  const defaultIndex = localCount ? 0 : -1;
  if (value && !commandOnly) {
    const address =
      !/\s/.test(value) &&
      (/^(?:[a-z][a-z\d+.\-]*:|localhost(?:[:/]|$)|\[|[./~])/i.test(value) || /^[^/]*[.@]/.test(value));
    choices.push({
      title: address ? 'Open address' : 'Search the web',
      detail: value,
      icon: address ? Globe2 : Search,
      action: () =>
        run(async () => {
          const url = address ? siteUrl(value).href : undefined;
          const self = await chrome.tabs.getCurrent();
          if (self?.id == null) throw new Error('Open this action from a workspace tab.');
          await assignWorkspaceTab(spaceId, self);
          if (url) return chrome.tabs.update(self.id, { url });
          return chrome.search.query({ text: value, tabId: self.id });
        }),
    });
  }
  // Highlight the chosen tab through reordering. A disappearance must never select another destination.
  const selected =
    index === 'web'
      ? localCount
      : index === null
        ? defaultIndex
        : typeof index === 'number'
          ? index < localCount
            ? index
            : -1
          : choices.findIndex(({ tab }) => tab && sameWorkspaceTab(tab, index));
  const visible = !!value;
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('[role="dialog"], [role="menu"]') ||
        (event.target as HTMLElement)?.matches('input, select, textarea, [contenteditable]')
      )
        return;
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, []);

  function choose(command?: Command) {
    if (!command) return;
    if (command === reader && question.length > 2000) {
      input.current?.setCustomValidity('Shorten the question to 2,000 characters before opening the reader.');
      input.current?.reportValidity();
      return;
    }
    input.current?.setCustomValidity('');
    setQuery('');
    setIndex(null);
    setOpen(false);
    command.action();
  }

  if (!open)
    return (
      <div className="flex items-center justify-center gap-1 max-sm:gap-0 md:gap-2">
        <Button
          variant="ghost"
          ref={trigger}
          data-workspace-find=""
          onClick={() => setOpen(true)}
          title="Find in workspace (/)"
          aria-label="Find in workspace"
          size="icon"
          className="ui-touch-target md:w-auto md:gap-2 md:px-3"
        >
          <Search />
          <span className="max-md:hidden">Find in workspace</span>
          <Kbd className="max-md:hidden">/</Kbd>
        </Button>
        {ask && (
          <Button
            variant="secondary"
            size="icon"
            className="ui-touch-target md:w-auto md:gap-2 md:px-3"
            title="Ask REZICS"
            aria-label="Ask REZICS"
            onClick={() => ask('')}
          >
            <Sparkles />
            <span className="max-md:hidden">Ask REZICS</span>
          </Button>
        )}
      </div>
    );
  return (
    <div
      className="relative max-md:absolute max-md:inset-x-0 max-md:top-full max-md:border-b max-md:bg-background max-md:p-2"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <InputGroup className="h-10">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          ref={input}
          data-workspace-query=""
          autoFocus
          type="text"
          value={query}
          role="combobox"
          aria-label="Search, open an address or run a command"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          aria-expanded={visible}
          aria-controls={visible ? 'results' : undefined}
          aria-activedescendant={visible && selected >= 0 ? 'result-' + selected : undefined}
          placeholder="Find tabs, links and actions"
          title="Type > for commands"
          onChange={(e) => {
            e.currentTarget.setCustomValidity('');
            setQuery(e.currentTarget.value);
            setIndex(null);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.currentTarget.setCustomValidity('');
              setQuery('');
              setIndex(null);
              setOpen(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }
            if (!visible) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              choose(choices[selected]);
            }
            if (choices.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              const next =
                e.key === 'ArrowUp' ? (selected <= 0 ? choices.length : selected) - 1 : (selected + 1) % choices.length;
              setIndex(next === localCount ? 'web' : (choices[next]?.tab ?? next));
              document.getElementById('result-' + next)?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
        <InputGroupAddon align="inline-end">
          {query ? (
            <InputGroupButton
              size="icon-sm"
              className="ui-touch-target"
              aria-label="Clear"
              onClick={() => {
                input.current?.setCustomValidity('');
                setQuery('');
                setIndex(null);
                input.current?.focus();
              }}
            >
              <X />
            </InputGroupButton>
          ) : (
            <Kbd className="max-sm:hidden">/</Kbd>
          )}
          {reader && (
            <InputGroupButton
              size="sm"
              variant="secondary"
              className="ui-touch-target"
              aria-label="Ask REZICS"
              title="Choose tabs and review before sending"
              onClick={() => choose(reader)}
            >
              <Sparkles />
              <span className="max-sm:hidden">Ask REZICS</span>
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
      {visible && (
        <ul id="results" role="listbox">
          {selected < 0 && index !== null && (
            <li role="presentation">
              <span role="status">The selection changed. Choose a result again.</span>
            </li>
          )}
          {choices.map((command, i) => (
            <li
              key={command.tab ? 'tab-' + command.tab.id : i}
              id={'result-' + i}
              aria-selected={i === selected}
              role="option"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(command)}
            >
              <command.icon className={command.effect ? 'max-sm:hidden' : undefined} />
              <span className="row-label">
                <bdi className={command.tab ? 'local-name' : undefined}>{command.title}</bdi>
                {command.detail && (
                  <small className={command.effect ? 'destination' : undefined}>{command.detail}</small>
                )}
              </span>
              {command.effect ? <small className="ms-auto shrink-0">{command.effect}</small> : <ArrowUpRight />}
            </li>
          ))}
          {!choices.length && <li>No matching commands</li>}
        </ul>
      )}
    </div>
  );
}
