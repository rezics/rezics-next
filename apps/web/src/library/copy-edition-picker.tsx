import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { readSparseWindows } from '../search/read-sparse-windows';
import { seenCursor } from '../search/visited-pages';
import { searchSubjectChoices } from '../subject/choice-search';
import { classifySubjectInput } from '../subject/pasted-reference';
import { CopyPlatform } from './copy-platform';
import { ResourceIdentifier } from '../resource-identifier';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Cover, sharedRatio } from '@rezics/ui/cover';
import {
  entityPickerPeers,
  entityPickerDistinction,
  entityPickerDistinctions,
  entityPickerPageDistinction,
  type EntityPickerSubject,
} from '@rezics/ui/entity-picker';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from '@rezics/ui/shadcn/combobox';
import { useEffect, useId, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PickerNavigation, type PickerPosition } from '../search/picker-navigation';
import { validSuggestionText } from '../search/contracts/suggestion-prefix';
import { ContentSubjectSearchError, searchContentSubjects } from '../threads/content-subject-search';

type Phase = 'idle' | 'loading' | 'ready' | 'invalid' | 'limit' | 'unavailable' | 'forbidden' | 'closed';
type Results = {
  phase: Phase;
  query: string;
  items: EntityPickerSubject[];
  page?: PickerPosition | undefined;
  next?: string | null;
  retryAt?: number | undefined;
};

export function EditionIdentity({
  subject,
  peers,
  exact = false,
}: {
  subject: EntityPickerSubject;
  peers?: readonly string[] | undefined;
  exact?: boolean;
}) {
  const preview = entityPickerDistinction(subject)?.preview;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Cover
        subject={subject}
        cover={subject.cover}
        src={coverSrc}
        ratio={sharedRatio([subject])}
        size="xs"
        decorative
        labels={{
          withheld: m.thread_cover_withheld(),
          reveal: m.thread_cover_reveal(),
          credit: m.thread_cover_credit(),
          via: m.thread_cover_via(),
        }}
      />
      <span className="grid min-w-0 gap-1 text-start">
        <span className="font-medium wrap-anywhere">
          {subject.title}
          {peers && !exact ? (
            <bdi className="ms-1 font-mono text-xs text-muted-foreground" dir="ltr">
              {shortenIdentifier(subject.id, peers)}
            </bdi>
          ) : preview && preview.text !== subject.id ? (
            <>
              {' '}
              <ResourceIdentifier value={subject.id} preview={preview} />
            </>
          ) : null}
        </span>
        <span className="text-sm text-muted-foreground">
          <MetaLine items={[subject.typeLabel, subject.year == null ? '' : String(subject.year)]} />
        </span>
        {exact ? (
          <bdi className="font-mono text-xs wrap-anywhere text-muted-foreground" dir="ltr">
            {subject.id}
          </bdi>
        ) : preview?.text === subject.id ? (
          <ResourceIdentifier value={subject.id} preview={preview} />
        ) : null}
      </span>
    </span>
  );
}

/** The shared subject lookup with a single exact edition and immediate invalidation on text edits. */
export function CopyEditionPicker({
  value,
  disabled,
  platform = false,
  label = platform ? m.library_copy_platform() : m.library_copy_edition(),
  onChange,
  inputMarker,
  onQuery,
  required,
  valid,
  mustChoose = false,
}: {
  inputMarker?: `data-${string}` | undefined;
  required?: boolean | undefined;
  valid?: boolean;
  mustChoose?: boolean;
  onQuery?: (query: string) => boolean;
  value: EntityPickerSubject | null;
  disabled: boolean;
  platform?: boolean;
  label?: string;
  onChange: (subject: EntityPickerSubject | null) => void;
}) {
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const [text, setText] = useState('');
  const [results, setResults] = useState<Results>({ phase: 'idle', query: '', items: [] });
  const pending = useRef<{ timer?: ReturnType<typeof setTimeout>; controller?: AbortController }>({});
  const cancel = () => {
    clearTimeout(pending.current.timer);
    pending.current.controller?.abort();
  };
  const waiting = useRetryWait(results.retryAt);
  useEffect(() => {
    if (disabled) setResults({ phase: 'idle', query: '', items: [] });
    return cancel;
  }, [disabled, platform]);

  function search(typed: string, page?: PickerPosition, delay = 250) {
    cancel();
    const query = typed.trim();
    const lookup = query && classifySubjectInput(query, window.location.origin);
    if (!lookup || lookup.kind === 'invalid' || (lookup.kind === 'name' && !validSuggestionText(query))) {
      const phase = !lookup ? 'idle' : lookup.kind === 'invalid' ? 'invalid' : 'limit';
      setResults({ phase, query, items: [] });
      return;
    }
    const controller = new AbortController();
    pending.current = { controller };
    setResults({ phase: 'loading', query, items: [], page });
    pending.current.timer = setTimeout(async () => {
      let reached = page;
      async function matches(start: PickerPosition) {
        const { value, history } = await readSparseWindows({
          signal: controller.signal,
          cursor: start.cursor ?? null,
          prior: start.trail.prior,
          read: (cursor, signal) => {
            reached = { ...start, cursor: cursor ?? undefined };
            return searchContentSubjects.page(query, signal, reached.cursor, platform ? 'rezics:Platform' : undefined);
          },
          next: ({ items, next }) => (items.length ? null : next),
        });
        if (
          value.next !== null &&
          (!value.next || seenCursor(history, value.next) || start.trail.prior.includes(value.next))
        )
          throw new Error('Invalid continuation.');
        return value;
      }
      try {
        const { items, next } = page
          ? await matches(page)
          : {
              items:
                platform && lookup.kind === 'name'
                  ? await searchContentSubjects(query, controller.signal, 'rezics:Platform')
                  : (await searchSubjectChoices(query, controller.signal)).filter(
                      (item) => !platform || item.types.includes('rezics:Platform'),
                    ),
              next: null,
            };
        if (controller.signal.aborted) return;
        if (list.current) list.current.scrollTop = 0;
        setResults({ phase: 'ready', query, items, page: reached, next });
      } catch (error) {
        if (!controller.signal.aborted)
          setResults({
            phase: error instanceof ContentSubjectSearchError ? error.reason : 'unavailable',
            query,
            page: reached,
            retryAt: error instanceof ContentSubjectSearchError ? error.retryAt : undefined,
            items: [],
          });
      }
    }, delay);
  }

  function move(page?: PickerPosition) {
    if (disabled || results.query !== text.trim()) return;
    input.current?.focus();
    search(text, page, 0);
  }

  const peers = entityPickerPeers(results.items);
  const error =
    results.phase === 'invalid'
      ? m.library_copy_lookup_reference()
      : results.phase === 'limit'
        ? m.library_copy_lookup_limit()
        : null;
  const hint = error ?? (platform ? m.library_copy_platform_hint() : m.library_copy_edition_hint());
  const status =
    results.phase === 'loading'
      ? m.library_copy_lookup_loading()
      : results.phase === 'unavailable'
        ? m.library_copy_lookup_unavailable()
        : results.phase === 'forbidden'
          ? m.library_copy_lookup_forbidden()
          : results.phase === 'closed'
            ? m.library_copy_lookup_closed()
            : results.phase === 'ready' && !results.items.length
              ? results.next
                ? m.search_recovery_sparse()
                : !results.page && searchSubjectChoices.canSearchAll(results.query)
                  ? m.search_no_suggestions()
                  : m.library_copy_lookup_empty()
              : null;

  return (
    <div className="grid min-w-0 gap-3">
      <Combobox
        items={results.items}
        filter={null}
        disabled={disabled}
        value={value}
        inputValue={text}
        itemToStringLabel={(subject: EntityPickerSubject) => subject.title}
        isItemEqualToValue={(a: EntityPickerSubject, b: EntityPickerSubject) => a.id === b.id}
        onValueChange={(subject: EntityPickerSubject | null) => {
          if (!subject) {
            onChange(null);
            return;
          }
          if (
            results.phase !== 'ready' ||
            results.query !== text.trim() ||
            !results.items.some((item) => item.id === subject.id)
          )
            return;
          cancel();
          setText(subject.title);
          setResults({ phase: 'idle', query: '', items: [] });
          const distinction = results.page
            ? entityPickerPageDistinction(subject)
            : entityPickerDistinctions(results.items, peers).get(subject.id);
          onChange(distinction ? { ...subject, distinction } : subject);
        }}
        onInputValueChange={(typed, details) => {
          if (details.reason === 'item-press' || details.isItemPress) return;
          if (details.reason !== 'input-change' && details.reason !== 'input-clear') return;
          setText(typed);
          if (onQuery?.(typed)) {
            // The import preview already resolves this address. Do not race it with a second result.
            cancel();
            setResults({ phase: 'idle', query: '', items: [] });
            return;
          }
          if (!onQuery) onChange(null);
          search(typed);
        }}
      >
        <ComboboxInput
          ref={input}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.key !== 'Tab' || event.shiftKey) return;
            const action = controls.current?.querySelector<HTMLButtonElement>('button:enabled');
            if (action) {
              event.preventDefault();
              action.focus();
            }
          }}
          aria-label={label}
          placeholder={label}
          onBlur={() => {
            // The chosen preview carries the name. Keep a pasted address editable only while typing.
            if (onQuery && valid && !value) setText('');
          }}
          aria-describedby={hintId}
          aria-invalid={!!error || undefined}
          {...(inputMarker ? { [inputMarker]: true } : {})}
          required={required && !valid}
          {...((onQuery && !valid) || (mustChoose && !value) || platform ? { pattern: '^$', title: hint } : {})}
          showTrigger={false}
          className="w-full"
        />
        <ComboboxContent aria-busy={results.phase === 'loading'} className="flex flex-col">
          <ComboboxList ref={list} className="min-h-0" aria-label={label} tabIndex={results.items.length ? 0 : -1}>
            {(subject: EntityPickerSubject) => (
              <ComboboxItem key={subject.id} value={subject}>
                <EditionIdentity subject={subject} peers={peers.get(subject.id)} exact={!!results.page} />
              </ComboboxItem>
            )}
          </ComboboxList>
          {(results.phase === 'ready' || results.page) && searchSubjectChoices.canSearchAll(results.query) && (
            <div ref={controls} className="shrink-0 px-2">
              <PickerNavigation
                position={results.page}
                next={results.next}
                locale={getLocale()}
                section={label}
                busy={disabled || results.phase === 'loading'}
                onChange={move}
              />
            </div>
          )}
        </ComboboxContent>
      </Combobox>
      <p id={hintId} role="status" className={error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
        {hint}
      </p>
      {status ? (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      ) : null}
      {results.phase === 'unavailable' || results.phase === 'forbidden' || results.phase === 'closed' ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          disabled={disabled || waiting}
          className="ui-control-sm justify-self-start px-0"
          onClick={() => move(results.page)}
        >
          {m.subject_view_retry()}
        </Button>
      ) : null}
      {value ? <EditionIdentity subject={value} /> : null}
    </div>
  );
}

/** Search text is never a platform reference. Only a selected result or an explicit clear changes the value. */
export function CopyPlatformPicker({
  id,
  label,
  disabled = false,
  onChange,
}: {
  id: string | undefined;
  label?: string | undefined;
  disabled?: boolean;
  onChange: (id: string, title: string) => void;
}) {
  const [selected, setSelected] = useState<EntityPickerSubject | null>(null);
  const current = selected?.id === id ? selected : null;
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm font-medium">{m.library_copy_platform()}</p>
      {id ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="min-w-0 wrap-anywhere">
            {current && entityPickerDistinction(current) ? (
              <EditionIdentity subject={current} />
            ) : (
              <CopyPlatform platformId={id} platformLabel={current?.title ?? label} />
            )}
          </span>
          <Button
            type="button"
            size="sm"
            className="ui-control-sm"
            variant="outline"
            disabled={disabled}
            onClick={() => {
              setSelected(null);
              onChange('', '');
            }}
          >
            {m.collection_workbench_clear_selection()}
          </Button>
        </div>
      ) : (
        <CopyEditionPicker
          value={null}
          disabled={disabled}
          platform
          onChange={(subject) => {
            if (!subject) return;
            setSelected(subject);
            onChange(subject.id, subject.title);
          }}
        />
      )}
    </div>
  );
}
