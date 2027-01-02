import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronDown } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from 'react';
import { valueLink } from '../../features/catalogue/value-link';
import { PlanOrder, SaveReadingPlan, planCopy, planLimit, type ReadingStop } from '../../library/reading-plan';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { csrfHeaders } from '../../session/browser-state';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { placementOrdinals } from './catalogue-chapters';
import { searchOccurrence, type ChapterBook, type ChapterFilters, type ChapterResult } from './chapter-discovery';
import { enteredChapterPosition, printedChapterPosition } from './chapter-number';
import type { ChapterSearchEntry } from './chapter-search';
import { pill, useWindows } from './chapter-windows';
import { characterTrailCopy } from './character-trail-copy';
import { readChapterStops } from './subject-contents-read';

type Stop = NonNullable<ChapterFilters['through']>;

export function StoppingPoint({
  entry,
  choose,
  cancel,
}: {
  entry: ChapterSearchEntry;
  choose: (stop: Stop, ordinal?: number) => void;
  cancel: () => void;
}) {
  const { book, viewer, generation } = entry;
  const locale = book.locale as Locale;
  const o = { locale };
  const copy = characterTrailCopy[locale];
  const [text, setText] = useState('');
  const [position, setPosition] = useState('');
  const [invalid, setInvalid] = useState(false);
  const data = { id: book.id, context: book.context, viewer, locale, position };
  const page = useWindows<Stop>(
    ['stops', generation, data],
    (cursor, signal) => readChapterStops({ data: { ...data, cursor }, headers: csrfHeaders(), signal }),
    null,
    !!position,
  );
  const multiple = page.rows.length > 1 || page.more;
  const exact = position && !page.busy && !page.failed && !multiple ? page.rows[0]?.item : undefined;
  const accept = useEffectEvent(choose);
  useEffect(() => {
    if (exact) accept(exact);
  }, [exact]);
  return (
    <form
      className="grid min-w-0 gap-3 text-sm wrap-anywhere"
      onSubmit={(event) => {
        event.preventDefault();
        const normalized = enteredChapterPosition(text, 96, (chapter) => m.atlas_reader_chapter({ chapter }, o));
        if (normalized) setText(normalized);
        setInvalid(!normalized);
        setPosition(normalized ?? '');
      }}
    >
      <p className="text-muted-foreground">{copy.how}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 gap-1">
          {copy.checkpoint}
          <Input
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            value={text}
            aria-invalid={invalid || undefined}
            className="ui-touch-target max-w-40 bg-background"
            onChange={(event) => {
              setText(event.currentTarget.value);
              setInvalid(false);
              setPosition('');
            }}
          />
        </label>
        <Button type="submit" className={pill}>
          {m.search_submit({}, o)}
        </Button>
        <Button type="button" className={pill} variant="ghost" onClick={cancel}>
          {copy.leave}
        </Button>
      </div>
      {invalid && <p role="alert">{m.book_catalogue_number({}, o)}</p>}
      {position && (
        <div className="flex min-w-0 flex-wrap items-center gap-2" aria-busy={page.busy}>
          {multiple &&
            page.rows.map(({ item }, index) => (
              <Button
                type="button"
                variant="outline"
                key={item.statement}
                className={pill}
                onClick={() => choose(item, index + 1)}
              >
                {copy.through} {item.position}
                {' · ' + m.literary_edition_chapters_entry({ number: index + 1 }, o)}
              </Button>
            ))}
          {page.empty && <p role="status">{m.book_catalogue_no_number({ position }, o)}</p>}
          {page.controls}
        </div>
      )}
    </form>
  );
}

/** One representative disclosed assertion per character. Its holder can be the chapter or its publication. */
export function TrailEvidence({
  book,
  item,
  name,
  remember,
  kind,
}: {
  book: ChapterBook;
  item: ChapterResult;
  name: (id: string) => string;
  remember: (top: number) => void;
  kind?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const locale = book.locale as Locale;
  const sources = item.matched.appearances?.filter(
    ({ holder, character }) =>
      (holder === item.chapter.id || holder === item.placement.holder) && item.matched.characters.includes(character),
  );
  if (!sources?.length) return null;
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    const row = trigger.current?.closest('li');
    remember((row ?? event.currentTarget).getBoundingClientRect().top);
  };
  const query = new URLSearchParams({ context: book.context });
  if (book.realm) query.set('realm', book.realm);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            ref={trigger}
            variant="ghost"
            type="button"
            size="sm"
            className={pill + ' justify-self-end px-1.5 text-muted-foreground'}
          />
        }
      >
        {m.relation_evidence_link({}, { locale })}
        <ChevronDown className={open ? 'rotate-180' : undefined} aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[var(--available-height)] max-w-[calc(100vw-2rem)] items-start gap-1 overflow-y-auto wrap-anywhere"
      >
        <PopoverTitle>{m.relation_evidence_link({}, { locale })}</PopoverTitle>
        {kind && <bdi className="text-xs text-muted-foreground">{kind}</bdi>}
        {open &&
          sources.map(({ character, holder, statement, cited }) => {
            const label =
              holder === item.chapter.id ? item.chapter.label.value : (item.volume?.label.value ?? book.label);
            const overview = subjectHref({ id: holder, label }, locale).href;
            const href = valueLink(
              overview,
              { id: holder, property: 'schema:character', statement, context: book.context },
              book.realm,
            );
            return (
              <a
                href={href}
                key={statement}
                onClick={follow}
                className="ui-touch-target inline-flex min-w-0 items-center gap-2 text-destination underline-offset-4 hover:underline"
              >
                <bdi>{name(character)}</bdi>
                {cited && <span className="text-xs text-muted-foreground">{characterTrailCopy[locale].cited}</span>}
              </a>
            );
          })}
        {open && item.chapter.label.value && (
          <a
            href={subjectViewHref(
              { id: item.chapter.id, label: item.chapter.label.value },
              locale,
              'discussion',
              query.toString(),
            )}
            className="ui-touch-target inline-flex items-center underline underline-offset-4"
            onClick={follow}
          >
            {m.subject_discussion({}, { locale })}
          </a>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function useTrailPlan(entry: ChapterSearchEntry, rows: { item: ChapterResult }[], initial?: string[]) {
  const { book, viewer } = entry;
  const locale = book.locale as Locale;
  const o = { locale };
  const [keys, setKeys] = useState<string[]>(() => Array.from(new Set(initial)));
  const ordinals = placementOrdinals(
    rows.map(({ item }) => ({
      statement: searchOccurrence(item),
      volume: item.volume?.statement,
      position: printedChapterPosition(item.placement.position),
      label: printedChapterPosition(item.placement.position) === undefined ? item.chapter.label.value : '',
    })),
  );
  const stops = new Map<string, ReadingStop & { key: string }>();
  for (const { item } of rows) {
    const { chapter, placement, volume } = item;
    const key = searchOccurrence(item);
    const ordinal = ordinals.get(key);
    const position = printedChapterPosition(placement.position);
    const part =
      position !== undefined
        ? m.atlas_reader_chapter({ chapter: position }, o)
        : chapter.label.value || m.literary_edition_chapters_unknown({}, o);
    stops.set(key, {
      key,
      chapterId: chapter.id,
      holderId: placement.holder,
      statementId: placement.statement,
      position,
      ...(volume ? { volumeStatementId: volume.statement, seriesId: book.id } : {}),
      label: [volume?.label.value, part, ordinal && m.literary_edition_chapters_entry({ number: ordinal }, o)]
        .filter(Boolean)
        .join(' · '),
    });
  }
  const selected = keys.flatMap((key) => (stops.has(key) ? [stops.get(key)!] : []));
  const limited = keys.length >= planLimit;
  const check = (key: string) => {
    const stop = stops.get(key);
    if (!stop) return null;
    const checked = keys.includes(key);
    return (
      <label className="ui-touch-target inline-flex cursor-pointer items-center justify-center">
        <Checkbox
          checked={checked}
          disabled={limited && !checked}
          aria-label={planCopy[locale].pick + ' · ' + stop.label}
          onCheckedChange={(active) => {
            if (active && !checked && !limited) setKeys([...keys, key]);
            if (!active && checked) setKeys(keys.filter((item) => item !== key));
          }}
        />
      </label>
    );
  };
  const preview = !!keys.length && (
    <section className="my-3 min-w-0 space-y-2 border-t pt-4">
      <h4 className="font-semibold">
        {planCopy[locale].plan} · {keys.length}/{planLimit}
      </h4>
      {limited && (
        <p role="status" className="text-sm">
          {m.library_selection_limit_reached({ limit: planLimit }, o)}
        </p>
      )}
      {selected.length === keys.length ? (
        <>
          {new Set(selected.map((item) => item.chapterId)).size < selected.length && (
            <p className="text-sm text-muted-foreground">{planCopy[locale].same}</p>
          )}
          <PlanOrder
            items={selected}
            render={(item) => <bdi>{item.label}</bdi>}
            name={(item) => item.label}
            change={(next) => setKeys(next.map((item) => item.key))}
          />
          <SaveReadingPlan
            stops={selected}
            context={book.context}
            locale={locale}
            viewer={viewer}
            title={book.label + ' · ' + characterTrailCopy[locale].trail}
          />
        </>
      ) : (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
          {planCopy[locale].changed}
          <Button type="button" variant="outline" className={pill} onClick={() => setKeys([])}>
            {m.action_cancel({}, o)}
          </Button>
        </div>
      )}
    </section>
  );
  return { check, preview, keys };
}
