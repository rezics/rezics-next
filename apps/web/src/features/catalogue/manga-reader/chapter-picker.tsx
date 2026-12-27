import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ChapterSeek } from '../../../books/reader/catalogue-chapters';
import { ChapterJump } from '../../../books/reader/catalogue-contents';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { readCatalogueChapterWindow } from '../../../books/reader/subject-contents-read';
import { m } from '../../../paraglide/messages.js';
import { languageName } from '../../../subject/language';
import { readPublicationLanguages } from './adaptation-read';
import { chapterChoices, maxCatchUp, type Scope, type Picked, type Book } from './continuation-choices';

export function ChapterPicker({
  anchor,
  book,
  scope,
  viewer,
  generation,
  titles,
  direct,
  earlier,
  pick,
}: {
  anchor?: { seek: ChapterSeek; origin: NonNullable<Picked['origin']> };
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
  const [statement, select] = useState(anchor?.seek.statement ?? '');
  const [before, setBefore] = useState(false);
  const seek = anchor?.seek ?? (position ? { position } : undefined);
  const languageData = { id: book.id, locale, context, viewer, spoiler, release: scope.release };
  const language = useQuery({
    queryKey: ['manga-publication-language', languageData, generation],
    queryFn: async ({ signal }) => {
      const codes = await readPublicationLanguages({ data: languageData, signal });
      if (!codes) throw new Error('Publication unavailable');
      return (
        codes.map((code) => languageName(code, locale) ?? code).join(' · ') || m.book_reader_language_unknown({}, o)
      );
    },
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const data = {
    id: book.id,
    locale,
    context,
    viewer,
    spoiler,
    inverse: false,
    cursor,
    before,
    ...(!cursor && seek ? { seek } : {}),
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
  const first = page?.items[0];
  const missing =
    anchor &&
    page &&
    !cursor &&
    !before &&
    (first?.statement !== anchor.seek.statement ||
      first?.id !== anchor.seek.subject ||
      (printedChapterPosition(first?.position) ?? '~') !== anchor.seek.position);
  const rows = missing ? [] : (page?.items ?? []);
  const languages = language.isError ? m.book_reader_language_unknown({}, o) : language.data;
  const publication = languages ? { ...book, caption: book.caption + ' · ' + languages } : book;
  const choices = chapterChoices(rows, publication, scope, direct ? [...earlier, direct] : earlier);
  const selected = choices.find((pick): pick is Picked => !!pick.href && pick.row.statement === statement);
  const chosen =
    selected && languages && (!anchor || !language.isError)
      ? anchor
        ? { ...selected, origin: anchor.origin }
        : selected
      : undefined;
  const limited = earlier.length >= maxCatchUp;
  const active = !!position || !!cursor;
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {language.isError ? (
          <>
            <span role="status">
              {m.subject_book_language({}, o)} · {m.subject_section_failed({}, o)}
            </span>
            <Button type="button" variant="outline" onClick={() => void language.refetch()}>
              {m.subject_section_retry({}, o)}
            </Button>
          </>
        ) : (
          <span className="text-muted-foreground">
            {m.subject_book_language({}, o)} · {language.data ?? m.subject_relation_loading({}, o)}
          </span>
        )}
        {anchor && page && !missing && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const showEarlier = !before && !cursor;
              setBefore(showEarlier);
              setCursor(null);
              select(showEarlier ? '' : anchor.seek.statement!);
            }}
          >
            {before || cursor ? m.manga_map_back({}, o) : m.book_catalogue_earlier({}, o)}
          </Button>
        )}
      </div>
      {!missing && (active || page?.next) && (
        <div className="flex flex-wrap items-center gap-2">
          {!anchor && (
            <ChapterJump
              locale={locale}
              active={active}
              jump={(value) => {
                select('');
                setCursor(null);
                setPosition(value);
              }}
            />
          )}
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
      {missing ? (
        <p role="status">{m.book_catalogue_missing({}, o)}</p>
      ) : query.isError ? (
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
                : cursor || before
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
                  value={selected?.row.statement ?? ''}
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
