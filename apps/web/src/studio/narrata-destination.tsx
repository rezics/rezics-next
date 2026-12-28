import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { Outcome } from '@rezics/narrata';
import { PageActions, useTitlePages } from './title-pages';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { destinationLabel, type chapterDestinations, type Destination } from './narrata-choice';
import { choiceCopy } from './narrata-choice-copy';
import { authorCopy } from './narrata-author-copy';
import type { OutlinePosition } from './outline-chapters';

type Source = ReturnType<typeof chapterDestinations>;

function useDestinations(source: Source, ids: readonly string[]) {
  return useSyncExternalStore((notify) => source.subscribe(notify, ids), source.labels, source.labels);
}

/** Reading a caption must never advance a paged outline or fetch another chapter. */
export function ChapterTransition({
  source,
  outcome,
  previous,
  locale,
}: {
  source: Source;
  outcome: Outcome;
  previous?: Outcome | undefined;
  locale: Locale;
}) {
  const titles = useDestinations(
    source,
    [outcome, previous].flatMap((step) => (step && 'occurrenceId' in step ? [step.occurrenceId] : [])),
  );
  const title = (step: Outcome) => {
    if (!('occurrenceId' in step)) return null;
    const name = titles.get(step.occurrenceId);
    if (!name && source.complete) return m.studio_book_history_chapter_unavailable({}, { locale });
    return name ? (
      <bdi className="inline-block max-w-full font-medium text-foreground wrap-anywhere">{destinationLabel(name)}</bdi>
    ) : null;
  };
  const to = title(outcome);
  const from = previous && title(previous);
  const sameKind = previous?.kind === outcome.kind && !!from && !!to;
  const copy = choiceCopy[locale];
  return (
    <>
      {previous && !sameKind && (
        <>
          {copy[previous.kind]}
          {from && <> · {from}</>}
          {' → '}
        </>
      )}
      {copy[outcome.kind]}
      {to && (
        <>
          {' · '}
          {sameKind && <>{from} → </>}
          {to}
        </>
      )}
    </>
  );
}

export function useChoiceDestinations(source: Source, selected: readonly string[], current: () => boolean) {
  const { outline } = source;
  const read = useCallback(
    async (cursor: string | null, signal: AbortSignal, position?: OutlinePosition) => {
      if (!current() || outline !== source.outline) throw new Error('Visit ended');
      const page = await source.page(cursor, signal, position);
      if (!current() || outline !== source.outline) throw new Error('Visit ended');
      return page;
    },
    [current, outline, source],
  );
  const pages = useTitlePages(read, !source.complete && !!selected.length, source.rememberPage, outline.revision);
  const labels = useDestinations(source, [...selected, ...pages.items.map((chapter) => chapter.id)]);
  const added = source.added;
  const chapters =
    source.complete ??
    (added && !pages.items.some((item) => item.id === added.id) ? [...pages.items, added] : pages.items);
  return {
    pages,
    chapters,
    lookup: (id: string) => chapters.find((item) => item.id === id) ?? labels.get(id),
    pending: pages.pending,
    failed: pages.error,
    more: pages.more,
  };
}

export function ChapterDestination({
  locale,
  destinations,
  value,
  onChange,
}: {
  locale: Locale;
  destinations: ReturnType<typeof useChoiceDestinations>;
  value: string;
  onChange: (value: string) => void;
}) {
  const copy = choiceCopy[locale];
  const { chapters, pending, more, failed, pages } = destinations;
  const [query, setQuery] = useState<string>();
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const selected = destinations.lookup(value) ?? null;
  const term = query?.trim().toLocaleLowerCase(locale);
  const match = (chapter: Destination) =>
    destinationLabel(chapter)
      .toLocaleLowerCase(locale)
      .includes(term ?? '');

  const pageControls = (
    <PageActions
      pages={pages}
      locale={locale}
      more={term ? authorCopy[locale].search : copy.more}
      {...(term ? { match } : {})}
      error={copy.failed}
      focus={() => input.current?.focus()}
    />
  );
  return (
    <div className="grid min-w-0 gap-1">
      <Combobox<Destination>
        items={chapters}
        onOpenChange={setOpen}
        value={selected}
        inputValue={query ?? (selected ? destinationLabel(selected) : '')}
        itemToStringLabel={destinationLabel}
        isItemEqualToValue={(a, b) => a.id === b.id}
        onValueChange={(item) => {
          pages.cancelSearch();
          setQuery(undefined);
          onChange(item?.id ?? '');
        }}
        onInputValueChange={(text, detail) => {
          // Closing the list on Tab clears Base UI's filter. Keep the user's query for the page action.
          if (detail.reason !== 'input-change') return;
          pages.cancelSearch();
          setQuery(text);
          onChange('');
        }}
      >
        <ComboboxInput
          ref={input}
          data-option-target
          className="w-full min-w-0"
          aria-label={copy.destination}
          placeholder={copy.search}
          showClear={Boolean(selected)}
          disabled={!pending && !failed && !chapters.length && !more && !pages.cursor && !selected}
        />
        <ComboboxContent className="flex flex-col">
          <ComboboxEmpty>{pending || failed ? null : copy.noResults}</ComboboxEmpty>
          <ComboboxList aria-label={copy.destination}>
            {(chapter: Destination) => (
              <ComboboxItem key={chapter.id} value={chapter}>
                <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                  <span>{destinationLabel(chapter)}</span>
                  {chapter.path ? <span className="text-xs text-muted-foreground">{chapter.path}</span> : null}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
          {pending || failed || more || pages.cursor ? (
            <div className="grid shrink-0 justify-center px-3 text-sm">{pageControls}</div>
          ) : null}
        </ComboboxContent>
      </Combobox>
      {selected?.path ? <p className="text-xs text-muted-foreground wrap-anywhere">{selected.path}</p> : null}
      {!pending && !failed && !selected && (value || (!more && !pages.cursor && !chapters.length)) ? (
        <p role="status">{value ? (more ? copy.unknown : copy.missing) : copy.empty}</p>
      ) : null}
      {!open ? pageControls : null}
    </div>
  );
}
