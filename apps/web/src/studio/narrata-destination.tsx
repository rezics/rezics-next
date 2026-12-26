import { useEffect, useState } from 'react';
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
  appendChapterPage,
  chapterIndex,
  type ChapterIndex,
  type ChoiceOutline,
  type Destination,
} from './narrata-choice';
import { choiceCopy } from './narrata-choice-copy';

/** Keep only the current chapter visit's explicitly requested title pages, including across edits. */
export function chapterDestinations(outline: ChoiceOutline) {
  let loaded: ChapterIndex | undefined;
  return {
    outline,
    loaded: () => loaded,
    remember: (index: ChapterIndex) => {
      loaded = index;
    },
  };
}

export function useChoiceDestinations(
  source: ReturnType<typeof chapterDestinations>,
  needed: boolean,
  current: () => boolean,
) {
  const { outline } = source;
  const [index, setIndex] = useState(() => source.loaded() ?? chapterIndex(outline));
  const [request, load] = useState<{ cursor: string | null } | null>(() =>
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
      if (!result?.ok || (result.value.nextCursor && index.cursors.has(result.value.nextCursor))) setFailed(true);
      else {
        const next = appendChapterPage(index, result.value);
        source.remember(next);
        setIndex(next);
      }
      load(null);
    }
    void read();
    return () => controller.abort();
  }, [current, index, needed, outline, request, source]);

  return {
    chapters: index.chapters,
    pending: request !== null,
    failed,
    more: index.next !== null,
    next: () => {
      setFailed(false);
      load({ cursor: index.next });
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
  const selected = chapters.find((item) => item.id === value) ?? null;
  const label = (chapter: Destination) => chapter.number + '. ' + chapter.title;
  return (
    <div className="grid min-w-0 gap-1">
      <Combobox<Destination>
        items={chapters}
        value={selected}
        inputValue={query ?? (selected ? label(selected) : '')}
        itemToStringLabel={label}
        isItemEqualToValue={(a, b) => a.id === b.id}
        onValueChange={(item) => {
          setQuery(undefined);
          onChange(item?.id ?? '');
        }}
        onInputValueChange={(text, detail) => {
          if (detail.reason !== 'input-change' && detail.reason !== 'input-clear') return;
          setQuery(text);
          onChange('');
        }}
      >
        <ComboboxInput
          className="w-full min-w-0"
          aria-label={copy.destination}
          placeholder={copy.search}
          showClear={Boolean(selected)}
          disabled={!chapters.length}
        />
        <ComboboxContent>
          <ComboboxEmpty>{copy.noResults}</ComboboxEmpty>
          <ComboboxList aria-label={copy.destination}>
            {(chapter: Destination) => (
              <ComboboxItem key={chapter.id} value={chapter}>
                <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                  <span>{label(chapter)}</span>
                  {chapter.path ? <span className="text-xs text-muted-foreground">{chapter.path}</span> : null}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {selected?.path ? <p className="text-xs text-muted-foreground wrap-anywhere">{selected.path}</p> : null}
      {pending ? <p role="status">{m.studio_draft_point_loading({}, { locale })}</p> : null}
      {failed ? <p role="alert">{copy.failed}</p> : null}
      {!pending && !failed && !selected && (value || (!more && !chapters.length)) ? (
        <p role="status">{value ? (more ? copy.unknown : copy.missing) : copy.empty}</p>
      ) : null}
      {!pending && (failed || more) ? (
        <Button type="button" variant="link" size="sm" className="ui-control-sm justify-self-start px-0" onClick={next}>
          {failed ? m.own_drafts_retry({}, { locale }) : copy.more}
        </Button>
      ) : null}
    </div>
  );
}
