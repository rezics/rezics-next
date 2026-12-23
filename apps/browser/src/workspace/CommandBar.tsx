import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { ArrowUpRight, Globe2, Search, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { siteUrl, type Run } from './library';

export type Command = {
  title: string;
  detail?: string;
  icon: LucideIcon;
  action: () => void;
};

export function CommandBar({
  commands,
  run,
  ask,
}: {
  commands: Command[];
  run: Run;
  ask?: (question: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [index, setIndex] = useState(0);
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
  const choices =
    asking && reader
      ? [reader]
      : commands.filter((c) => (c.title + ' ' + (c.detail || '')).toLowerCase().includes(needle)).slice(0, 7);
  if (value && !commandOnly) {
    const address =
      !/\s/.test(value) &&
      (/^(?:[a-z][a-z\d+.\-]*:|localhost(?:[:/]|$)|\[|[./~])/i.test(value) || /^[^/]*[.@]/.test(value));
    choices.unshift({
      title: address ? 'Open address' : 'Search the web',
      detail: value,
      icon: address ? Globe2 : Search,
      action: () =>
        run(async () => {
          if (address) return chrome.tabs.update({ url: siteUrl(value).href });
          return chrome.search.query({ text: value, disposition: 'CURRENT_TAB' });
        }),
    });
  }
  const selected = Math.min(index, choices.length - 1);
  const visible = focused && !!value;
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        document.querySelector('[role="dialog"]') ||
        (event.target as HTMLElement)?.matches('input, select, textarea, [contenteditable]')
      )
        return;
      event.preventDefault();
      input.current?.focus();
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
    setIndex(0);
    input.current?.blur();
    command.action();
  }

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <InputGroup className="h-10">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          ref={input}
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
          placeholder="Search or enter a URL"
          title="Type > for commands"
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            e.currentTarget.setCustomValidity('');
            setQuery(e.currentTarget.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.currentTarget.setCustomValidity('');
              setQuery('');
              input.current?.blur();
            }
            if (!visible) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              choose(choices[selected]);
            }
            if (choices.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              const next = (selected + (e.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length;
              setIndex(next);
              document.getElementById('result-' + next)?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
        <InputGroupAddon align="inline-end">
          {query ? (
            <InputGroupButton
              size="icon-sm"
              aria-label="Clear"
              onClick={() => {
                input.current?.setCustomValidity('');
                setQuery('');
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
          {choices.map((command, i) => (
            <li
              key={i}
              id={'result-' + i}
              aria-selected={i === selected}
              role="option"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(command)}
            >
              <command.icon />
              <span className="row-label">
                <bdi>{command.title}</bdi>
                {command.detail && <small>{command.detail}</small>}
              </span>
              <ArrowUpRight />
            </li>
          ))}
          {!choices.length && <li>No matching commands</li>}
        </ul>
      )}
    </div>
  );
}
