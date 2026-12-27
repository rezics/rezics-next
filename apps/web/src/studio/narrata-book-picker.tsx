import { ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { choiceMemoryKey, compileChapter } from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { HostedTarget } from './hosted-contract';
import { authorCopy } from './narrata-author-copy';
import { choiceCopy } from './narrata-choice-copy';
import { type DraftChapter, type DraftSource } from './narrata-draft';

type Page<T> = { items: T[]; nextCursor: string | null };
type Read<T> = (cursor: string | null, signal: AbortSignal) => Promise<Page<T>>;

/** Only explicit searches advance across multiple title pages. Opening a picker never loads a Book's bodies. */
export function useTitlePages<T>(read: Read<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const [error, setError] = useState(false);
  const [request, start] = useState<{ match?: (item: T) => boolean } | null>({});
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function page() {
      let next = cursor;
      try {
        for (let i = 0; i < 25; i++) {
          const result = await read(next, signal);
          if (signal.aborted) return;
          next = result.nextCursor;
          if (next && seen.current.has(next)) throw new Error('Repeated title page');
          if (next) seen.current.add(next);
          setItems((previous) => previous.concat(result.items));
          setCursor(next);
          if (!next || !request?.match || result.items.some(request.match)) break;
        }
      } catch {
        if (!signal.aborted) setError(true);
      } finally {
        if (!signal.aborted) start(null);
      }
    }
    void page();
    return () => controller.abort();
  }, [request, read]);
  return {
    items,
    error,
    pending: !!request,
    more: !!cursor,
    load(match?: (item: T) => boolean) {
      setError(false);
      start(match ? { match } : {});
    },
  };
}

export function PageActions<T>({
  locale,
  pages,
  more,
  match,
}: {
  locale: Locale;
  pages: ReturnType<typeof useTitlePages<T>>;
  more: string;
  match?: (item: T) => boolean;
}) {
  if (pages.pending) return <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>;
  if (!pages.error && !pages.more) return null;
  return (
    <>
      {pages.error ? <p role="alert">{authorCopy[locale].unavailable}</p> : null}
      <Button
        type="button"
        className="ui-control-sm justify-self-start px-0"
        variant="link"
        size="sm"
        onClick={() => pages.load(match)}
      >
        {pages.error ? m.own_drafts_retry({}, { locale }) : more}
      </Button>
    </>
  );
}

export function TitleRow({ label, detail, onClick }: { label: ReactNode; detail?: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="ui-control grid h-auto min-h-11 w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 rounded-none px-2 py-2 text-start whitespace-normal wrap-anywhere"
      onClick={onClick}
    >
      <span className="grid min-w-0 gap-0.5">
        <span>{label}</span>
        {detail ? <span className="min-w-0 text-xs font-normal text-muted-foreground">{detail}</span> : null}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground rtl:rotate-180" />
    </Button>
  );
}

export const chapterTitle = (chapter: DraftChapter) => (chapter.number ? chapter.number + '. ' : '') + chapter.title;
type Source = { source: DraftSource; locale: Locale; occurrenceId?: string | undefined };
export function ChapterPicker({
  source,
  locale,
  occurrenceId,
  choose,
}: Source & { choose: (chapter: DraftChapter) => void }) {
  const copy = choiceCopy[locale];
  const words = authorCopy[locale];
  const pages = useTitlePages(source.page);
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase(locale);
  const match = (item: DraftChapter) => (chapterTitle(item) + ' ' + item.path).toLocaleLowerCase(locale).includes(term);
  const matches = pages.items.filter(match);
  const found = pages.items.find((item) => item.occurrenceId === occurrenceId);
  const [direct, setDirect] = useState<DraftChapter>();
  useEffect(() => {
    if (!occurrenceId || found || pages.pending || !pages.more || direct) return;
    const controller = new AbortController();
    void source
      .chapter(occurrenceId, null, controller.signal)
      .then((item) => {
        if (!controller.signal.aborted) setDirect(item);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [occurrenceId, source, found, pages.pending, pages.more, direct]);
  const active = found ?? direct;
  return (
    <div className="grid min-w-0 gap-2">
      <Input
        type="search"
        aria-label={copy.search}
        placeholder={copy.search}
        value={query}
        onKeyDown={preventSubmit}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="grid max-h-60 min-w-0 divide-y overflow-y-auto">
        {active && !term ? (
          <TitleRow
            label={words.thisChapter + ' · ' + chapterTitle(active)}
            detail={active.path}
            onClick={() => choose(active)}
          />
        ) : null}
        {matches.map((chapter) =>
          !term && active === chapter ? null : (
            <TitleRow
              key={chapter.occurrenceId}
              label={chapterTitle(chapter)}
              detail={chapter.path}
              onClick={() => choose(chapter)}
            />
          ),
        )}
      </div>
      {!matches.length && !pages.pending && !pages.error ? (
        <p role="status">{!pages.items.length && !pages.more ? copy.empty : copy.noResults}</p>
      ) : null}
      <PageActions locale={locale} pages={pages} more={term ? words.search : copy.more} {...(term ? { match } : {})} />
    </div>
  );
}

function preventSubmit(event: React.KeyboardEvent) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
}

export type StoryDraft = { chapter: DraftChapter; body: DocumentSnapshot; target: HostedTarget };
export function DraftBody({
  source,
  locale,
  chapter,
  local,
  children,
}: {
  source: DraftSource;
  locale: Locale;
  chapter: DraftChapter;
  local?: (() => DocumentSnapshot | null) | undefined;
  children: (draft: StoryDraft) => ReactNode;
}) {
  const [attempt, retry] = useState(0);
  const [result, set] = useState<StoryDraft | null | 'error'>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      try {
        const result = local ? { body: local(), target: chapter.target } : await source.read(chapter, signal, true);
        if (!result.body) throw new Error('Unavailable chapter');
        compileChapter(result.body);
        if (!signal.aborted) set({ chapter, body: result.body, target: result.target });
      } catch {
        if (!signal.aborted) set('error');
      }
    }
    void read();
    return () => controller.abort();
  }, [source, chapter, local, attempt]);
  if (!result) return <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>;
  if (result === 'error')
    return (
      <div>
        <p role="alert">{authorCopy[locale].unavailable}</p>
        <Button
          type="button"
          variant="link"
          onClick={() => {
            set(null);
            retry(attempt + 1);
          }}
        >
          {m.own_drafts_retry({}, { locale })}
        </Button>
      </div>
    );
  return children(result);
}

export type PickedOption = { key: string; label: string; kind?: 'flag' | 'counter' };
export function OptionPicker({
  source,
  locale,
  occurrenceId,
  local,
  atlas,
  names,
  choose,
}: Source & {
  local?: (() => DocumentSnapshot | null) | undefined;
  atlas?: boolean;
  names?: ((body: DocumentSnapshot) => Map<string, 'flag' | 'counter'>) | undefined;
  choose: (selection: PickedOption) => void;
}) {
  const [chapter, set] = useState<DraftChapter>();
  const [any, setAny] = useState(false);
  const [query, search] = useState('');
  const words = authorCopy[locale];
  const copy = choiceCopy[locale];
  const id = useId();
  if (!chapter) return <ChapterPicker source={source} locale={locale} occurrenceId={occurrenceId} choose={set} />;
  return (
    <div className="grid min-w-0 gap-2" data-private-writing>
      <Button
        type="button"
        variant="link"
        className="ui-control h-auto justify-self-start p-0 whitespace-normal wrap-anywhere"
        onClick={() => {
          set(undefined);
          search('');
          setAny(false);
        }}
      >
        {words.chapter} · {chapterTitle(chapter)}
      </Button>
      <DraftBody
        source={source}
        locale={locale}
        chapter={chapter}
        local={occurrenceId === chapter.occurrenceId ? local : undefined}
      >
        {({ body }) => {
          if (names) {
            const list = [...names(body)];
            if (!list.length) return <p>{words.noNames}</p>;
            return (
              <div className="grid max-h-56 min-w-0 divide-y overflow-y-auto">
                {list.map(([key, kind]) => (
                  <TitleRow
                    key={key}
                    label={key}
                    detail={kind === 'flag' ? words.flag : copy.key}
                    onClick={() => choose({ key, label: key, kind })}
                  />
                ))}
              </div>
            );
          }
          const { choices } = compileChapter(body);
          const options = choices.flatMap((c, index) =>
            c.options.filter((o) => atlas || o.remember).map((o) => ({ option: o, number: index + 1 })),
          );
          if (!choices.length) return <p>{words.empty}</p>;
          return (
            <>
              {atlas ? (
                <label className="ui-touch-target flex items-center gap-2">
                  <Checkbox checked={any} onCheckedChange={(v) => setAny(!!v)} />
                  {words.any}
                </label>
              ) : null}
              {options.length > 8 ? (
                <Input
                  type="search"
                  aria-label={words.select}
                  placeholder={words.select}
                  value={query}
                  onKeyDown={preventSubmit}
                  onChange={(e) => search(e.target.value)}
                />
              ) : null}
              {options.length ? (
                <div className="grid max-h-64 min-w-0 divide-y overflow-y-auto" aria-labelledby={id}>
                  <p id={id} className="sr-only">
                    {words.select}
                  </p>
                  {options
                    .filter(({ option }) =>
                      option.label.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale)),
                    )
                    .map(({ option, number }) => (
                      <TitleRow
                        key={option.id}
                        label={option.label}
                        detail={copy.title + ' ' + number}
                        onClick={() =>
                          choose({
                            key: any ? option.id : choiceMemoryKey(chapter.occurrenceId, option.id),
                            label: chapterTitle(chapter) + ' · ' + option.label,
                          })
                        }
                      />
                    ))}
                </div>
              ) : null}
              {!atlas && options.length < choices.reduce((sum, p) => sum + p.options.length, 0) ? (
                <p className="text-muted-foreground">{words.enable}</p>
              ) : null}
            </>
          );
        }}
      </DraftBody>
    </div>
  );
}
