import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useQuery } from '@tanstack/react-query';
import { ArrowUp, ArrowUpRight, Copy, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ChapterJump, useChapterViewer } from '../../../books/reader/catalogue-contents';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { readCatalogueChapterWindow } from '../../../books/reader/subject-contents-read';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { subjectViewHref } from '../../../subject/subject-href';
import type { Related, Subject, PageLink } from '../../pages/shared';
import type { MangaReaderRow } from './model';

import {
  chapterChoices,
  holdersFor,
  screenWorks,
  maxCatchUp,
  type Book,
  type Picked,
  type Scope,
} from './continuation-choices';

function ChapterPicker({
  book,
  scope,
  viewer,
  generation,
  titles,
  direct,
  earlier,
  pick,
}: {
  book: Book;
  scope: Scope;
  viewer: string | null;
  generation: number;
  titles: boolean;
  direct: Picked | undefined;
  earlier: Picked[];
  pick: (chapter: Picked, first: boolean) => void;
}) {
  const { locale, context, spoiler } = scope;
  const o = { locale };
  const [cursor, setCursor] = useState<string | null>(null);
  const [position, setPosition] = useState<string>();
  const [statement, select] = useState('');
  const data = {
    id: book.id,
    locale,
    context,
    viewer,
    spoiler,
    inverse: false,
    cursor,
    ...(position ? { seek: { position } } : {}),
  };
  const query = useQuery({
    queryKey: ['manga-continuation', data, generation],
    queryFn: async ({ signal }) => {
      const page = await readCatalogueChapterWindow({ data, signal });
      if (!page) throw new Error('Chapter window unavailable');
      return page;
    },
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const page = query.isError ? undefined : query.data;
  const rows = page?.items ?? [];
  const choices = chapterChoices(rows, book, scope, direct ? [...earlier, direct] : earlier);
  const chosen = choices.find((pick): pick is Picked => !!pick.href && pick.row.statement === statement);
  const limited = earlier.length >= maxCatchUp;
  const active = !!position || !!cursor;
  return (
    <div className="min-w-0 space-y-2">
      {(active || page?.next) && (
        <div className="flex flex-wrap items-center gap-2">
          <ChapterJump
            locale={locale}
            active={active}
            jump={(value) => {
              select('');
              setCursor(null);
              setPosition(value);
            }}
          />
          {page?.next && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                select('');
                setPosition(undefined);
                setCursor(page.next);
              }}
            >
              {m.manga_reader_next({}, o)}
            </Button>
          )}
        </div>
      )}
      {query.isError ? (
        <div role="status" className="flex flex-wrap items-center gap-2">
          {m.subject_section_failed({}, o)}
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            {m.subject_section_retry({}, o)}
          </Button>
        </div>
      ) : !page ? (
        <p role="status">{m.subject_relation_loading({}, o)}</p>
      ) : (
        <>
          {position && printedChapterPosition(rows[0]?.position) !== position && (
            <p role="status">{m.book_catalogue_no_number({ position }, o)}</p>
          )}
          {!rows.length && !position && (
            <p role="status">
              {page.next
                ? m.manga_reader_window_empty_more({}, o)
                : cursor
                  ? m.manga_reader_window_empty({}, o)
                  : m.book_catalogue_empty({}, o)}
            </p>
          )}
          {!!rows.length && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-full sm:basis-48">
                <ChoiceField
                  wrap
                  aria-label={m.book_reader_chapter({}, o)}
                  value={statement}
                  onValueChange={select}
                  items={[
                    { value: '', label: m.manga_after_choose({}, o) },
                    ...choices.map(({ row, caption, href }) => ({
                      disabled: !href,
                      value: row.statement,
                      label: [caption, titles && row.label, !href && m.book_catalogue_missing({}, o)]
                        .filter(Boolean)
                        .join(' · '),
                    })),
                  ]}
                />
              </div>
              <Button
                type="button"
                className="max-sm:flex-1"
                disabled={!chosen || direct?.row.statement === statement}
                onClick={() => chosen && pick(chosen, false)}
              >
                {m.manga_after_direct({}, o)}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="max-sm:flex-1"
                disabled={
                  !chosen ||
                  limited ||
                  direct?.row.statement === statement ||
                  earlier.some((item) => item.row.statement === statement)
                }
                onClick={() => chosen && pick(chosen, true)}
              >
                {m.manga_after_add({}, o)}
              </Button>
            </div>
          )}
          {limited && <p role="status">{m.manga_after_limit({}, o)}</p>}
        </>
      )}
    </div>
  );
}

function CopyPlan({ text, locale }: { text: string; locale: Locale }) {
  const [state, setState] = useState<'copied' | 'failed'>();
  const o = { locale };
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState('copied');
          } catch {
            setState('failed');
          }
        }}
      >
        <Copy aria-hidden />
        {m.manga_after_copy({}, o)}
      </Button>
      <div role="status">
        {state === 'copied' && m.work_names_copied({}, o)}
        {state === 'failed' && (
          <>
            <p>{m.following_reading_copy_failed({}, o)}</p>
            <textarea
              className="w-full rounded border p-2"
              rows={5}
              aria-label={m.manga_after_plan({}, o)}
              readOnly
              value={text}
              onFocus={(event) => event.currentTarget.select()}
            />
          </>
        )}
      </div>
    </div>
  );
}

function Planner({
  books,
  scope,
  viewer,
  generation,
  works,
  link: Link,
}: {
  works: Book[];
  link: PageLink;
  books: Book[];
  scope: Scope;
  viewer: string | null;
  generation: number;
}) {
  const { locale } = scope;
  const o = { locale };
  const holderControl = useRef<HTMLButtonElement>(null);
  const [screen, setScreen] = useState('');
  const [watched, setWatched] = useState('');
  const [holder, setHolder] = useState(books[0]!.id);
  const [titles, setTitles] = useState(false);
  const [direct, setDirect] = useState<Picked>();
  const [earlier, setEarlier] = useState<Picked[]>([]);
  const book = books.find((item) => item.id === holder);
  const work = works.find((item) => item.id === screen);
  const params = new URLSearchParams({ context: scope.context });
  if (scope.realm) params.set('realm', scope.realm);
  const screenHref = work && subjectViewHref(work, locale, 'overview', params.toString());
  const picks = direct ? [...earlier, direct] : earlier;
  const name = ({ book, caption }: Picked) => book.caption + ' · ' + caption;
  const line = (item: Picked) => name(item) + '\n' + new URL(item.href, browserPublicOrigin()).href;
  const text = direct
    ? [
        m.manga_after_plan({}, o),
        ...(screenHref && work ? [work.caption, new URL(screenHref, browserPublicOrigin()).href] : []),
        watched.trim(),
        m.manga_after_unknown({}, o),
        m.manga_after_jump({}, o),
        line(direct),
        ...(earlier.length ? [m.manga_after_gaps({}, o), ...earlier.map(line)] : []),
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  function entry(item: Picked, index?: number) {
    const label = name(item);
    return (
      <div className="flex min-w-0 items-center gap-1">
        <a
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target flex min-w-0 flex-1 items-center gap-2 text-primary underline underline-offset-4"
        >
          <bdi>
            {label}
            {titles && item.row.label && ' · ' + item.row.label}
          </bdi>
          <ArrowUpRight className="size-4 shrink-0" aria-hidden />
          <span className="sr-only">{m.books_catalogue_new_tab({}, o)}</span>
        </a>
        {index !== undefined && index > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            aria-label={m.editor_preferences_move_up({}, o) + ' · ' + label}
            onClick={(event) => {
              if (index === 1) event.currentTarget.parentElement?.querySelector('a')?.focus();
              const next = [...earlier];
              next.splice(index, 1);
              next.splice(index - 1, 0, item);
              setEarlier(next);
            }}
          >
            <ArrowUp aria-hidden />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.book_chapter_search_remove({ name: label }, o)}
          onClick={(event) => {
            const listItem = event.currentTarget.closest('li');
            const next = (listItem?.nextElementSibling ?? listItem?.previousElementSibling)?.querySelector('a');
            (next ?? holderControl.current)?.focus();
            if (index === undefined) setDirect(undefined);
            else setEarlier(earlier.filter((pick) => pick !== item));
          }}
        >
          <X aria-hidden />
        </Button>
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {works.length > 0 && (
          <div className="flex min-w-0 items-end gap-2">
            <div className="min-w-0 flex-1">
              <ChoiceField
                wrap
                label={m.manga_after_linked({}, o)}
                value={screen}
                onValueChange={setScreen}
                items={[
                  { value: '', label: m.access_choose({}, o) },
                  ...works.map(({ id, caption }) => ({ value: id, label: caption })),
                ]}
              />
            </div>
            {screenHref && work && (
              <Link
                href={screenHref}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-touch-target inline-flex shrink-0 items-center justify-center rounded-full hover:bg-muted"
              >
                <span className="sr-only">{work.caption}</span>
                <ArrowUpRight className="size-4 shrink-0" aria-hidden />
                <span className="sr-only">{m.books_catalogue_new_tab({}, o)}</span>
              </Link>
            )}
          </div>
        )}
        <label className="flex min-w-0 flex-col gap-1.5 font-medium">
          {m.manga_after_watched({}, o)}
          <Input
            value={watched}
            maxLength={128}
            autoComplete="off"
            onChange={(event) => setWatched(event.target.value)}
          />
        </label>
        <ChoiceField
          wrap
          ref={holderControl}
          label={m.book_catalogue_parent({}, o)}
          value={holder}
          onValueChange={setHolder}
          items={books.map(({ id, caption }) => ({ value: id, label: caption }))}
        />
        <label className="ui-touch-target inline-flex items-center gap-2 self-end">
          <Checkbox checked={titles} onCheckedChange={setTitles} />
          {m.manga_after_titles({}, o)}
        </label>
      </div>
      {book && (
        <ChapterPicker
          key={book.id}
          {...{ book, scope, viewer, generation, titles, direct, earlier }}
          pick={(chapter, first) => {
            if (first) setEarlier([...earlier, chapter]);
            else {
              setDirect(chapter);
              setEarlier(earlier.filter((item) => item.row.statement !== chapter.row.statement));
            }
          }}
        />
      )}
      {!!picks.length && (
        <section className="space-y-2 border-t pt-3">
          <h3 className="text-base font-semibold">{m.manga_after_plan({}, o)}</h3>
          <div aria-live="polite" className="space-y-2">
            {direct && (
              <div>
                <p className="font-medium">{m.manga_after_jump({}, o)}</p>
                {entry(direct)}
              </div>
            )}
            {!!earlier.length && (
              <div>
                <p className="font-medium">{m.manga_after_gaps({}, o)}</p>
                <ol className="ms-5 list-decimal">
                  {earlier.map((item, i) => (
                    <li key={item.row.statement}>{entry(item, i)}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
          <p className="text-muted-foreground">{m.manga_after_local({}, o)}</p>
          {text && <CopyPlan key={text} text={text} locale={locale} />}
        </section>
      )}
    </div>
  );
}

type Props = {
  subject: Subject;
  label: string;
  related: Related;
  rows: MangaReaderRow[];
  scope: Scope;
  link: PageLink;
};

function ContinuationVisit({ subject, label, related, rows, scope, link: Link }: Props) {
  const { viewer, generation, ready, unavailable } = useChapterViewer();
  const { locale } = scope;
  const o = { locale };
  const works = screenWorks(subject, related, scope);
  const books = holdersFor(subject, label, rows);
  return (
    <div className="max-w-3xl space-y-3 py-2 text-sm wrap-anywhere">
      <p>{m.manga_after_unknown({}, o)}</p>
      {ready ? (
        <Planner
          key={JSON.stringify([viewer, generation, scope])}
          link={Link}
          {...{ works, books, scope, viewer, generation }}
        />
      ) : (
        <p role="status">{unavailable ? m.subject_section_failed({}, o) : m.subject_relation_loading({}, o)}</p>
      )}
    </div>
  );
}

export function MangaContinuation(props: Props) {
  const [visited, setVisited] = useState(false);
  return (
    <details
      data-slot="manga-continuation"
      className="min-w-0"
      onToggle={(event) => {
        if (event.currentTarget.open) setVisited(true);
      }}
    >
      <NativeDisclosureSummary className="text-base font-semibold text-primary">
        {m.manga_after_title({}, { locale: props.scope.locale })}
      </NativeDisclosureSummary>
      {visited && <ContinuationVisit {...props} />}
    </details>
  );
}
