import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Outcome } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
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
import {
  chapterIndex,
  destinationLabel,
  listedDestinations,
  type chapterDestinations,
  type Destination,
} from './narrata-choice';
import { choiceCopy } from './narrata-choice-copy';
import { authorCopy } from './narrata-author-copy';

/** Reading a caption must never advance a paged outline or fetch another chapter. */
export function ChapterTransition({
  source,
  outcome,
  previous,
  locale,
}: {
  source: ReturnType<typeof chapterDestinations>;
  outcome: Outcome;
  previous?: Outcome | undefined;
  locale: Locale;
}) {
  const titles = useSyncExternalStore(source.subscribe, source.titles, source.titles);
  const title = (step: Outcome) => {
    if (!('occurrenceId' in step)) return null;
    const name = titles.get(step.occurrenceId);
    if (!name && source.loaded()?.next === null) return m.studio_book_history_chapter_unavailable({}, { locale });
    return name ? (
      <bdi className="inline-block max-w-full font-medium text-foreground wrap-anywhere">{name}</bdi>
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

export function useChoiceDestinations(
  source: ReturnType<typeof chapterDestinations>,
  needed: boolean,
  current: () => boolean,
) {
  const { original: outline } = source;
  const [index, setIndex] = useState(() => source.loaded() ?? chapterIndex(outline));
  const [request, load] = useState<{ cursor: string | null; term?: string; pages?: number } | null>(() =>
    'native' in outline && !source.loaded() ? { cursor: null } : null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!needed || !request || !('native' in outline) || !current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    const revision = {
      catalogueId: outline.catalogueId,
      revisionId: outline.revision,
      kind: 'structure' as const,
      sourceRevisionId: null,
    };
    const { native } = outline;
    const { cursor } = request;
    async function read() {
      const result = await native.readOutlineWindow({ revision, cursor }, signal).catch(() => null);
      if (signal.aborted || !current()) return;
      const next = result?.ok && source.rememberPage(cursor, result.value);
      if (!next) setFailed(true);
      else {
        setIndex(next);
        const term = request?.term;
        const pages = request?.pages ?? 0;
        if (
          term &&
          next.next &&
          pages < 24 &&
          !next.chapters.slice(index.chapters.length).some((c) => destinationLabel(c).toLowerCase().includes(term))
        ) {
          load({ cursor: next.next, term, pages: pages + 1 });
          return;
        }
      }
      load(null);
    }
    void read();
    return () => controller.abort();
  }, [current, index, needed, outline, request, source]);

  return {
    chapters: listedDestinations(index, source.additions, !!request || failed),
    pending: request !== null,
    failed,
    more: index.next !== null,
    next: (query?: string) => {
      setFailed(false);
      load({ cursor: index.next, term: query?.trim().toLowerCase() ?? '' });
    },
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
  const { chapters, pending, more, failed, next } = destinations;
  const [query, setQuery] = useState<string>();
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const selected = chapters.find((item) => item.id === value) ?? null;

  const pageControls = (
    <>
      {pending ? <p role="status">{m.studio_draft_point_loading({}, { locale })}</p> : null}
      {failed ? <p role="alert">{copy.failed}</p> : null}
      {!pending && (failed || more) ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="ui-control-sm h-auto min-w-0 justify-self-start px-0 whitespace-normal wrap-anywhere"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus();
            next(query);
          }}
        >
          {failed ? m.own_drafts_retry({}, { locale }) : query?.trim() ? authorCopy[locale].search : copy.more}
        </Button>
      ) : null}
    </>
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
          setQuery(undefined);
          onChange(item?.id ?? '');
        }}
        onInputValueChange={(text, detail) => {
          // Closing the list on Tab clears Base UI's filter. Keep the user's query for the page action.
          if (detail.reason !== 'input-change') return;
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
          disabled={!chapters.length && !more}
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
          {pending || failed || more ? (
            <div className="grid shrink-0 justify-center px-3 text-sm">{pageControls}</div>
          ) : null}
        </ComboboxContent>
      </Combobox>
      {selected?.path ? <p className="text-xs text-muted-foreground wrap-anywhere">{selected.path}</p> : null}
      {!pending && !failed && !selected && (value || (!more && !chapters.length)) ? (
        <p role="status">{value ? (more ? copy.unknown : copy.missing) : copy.empty}</p>
      ) : null}
      {!open ? pageControls : null}
    </div>
  );
}
