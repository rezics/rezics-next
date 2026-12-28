import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ChapterSeek } from '../../../books/reader/catalogue-chapters';
import { ChapterJump } from '../../../books/reader/catalogue-contents';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { readCatalogueChapterWindow } from '../../../books/reader/subject-contents-read';
import { locales } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { languageName } from '../../../subject/language';
import { readPublicationLanguages } from '../publication-languages';
import { planCopy } from '../../../library/reading-plan';
import { chapterChoices, maxCatchUp, type Scope, type Picked, type Book } from './continuation-choices';

export function ChapterPicker({
  anchor,
  required,
  requireLanguage,
  book,
  scope,
  viewer,
  generation,
  titles,
  direct,
  earlier,
  pick,
}: {
  required: string;
  requireLanguage: (value: string) => void;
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
      return codes;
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
  const available = language.isError ? [] : language.data;
  const evidence = available?.find(({ tag }) => tag === required);
  const tags = available?.map(({ tag }) => tag) ?? [];
  const name = (code: string) => languageName(code, locale) ?? code;
  const languages = available ? tags.map(name).join(' · ') || m.book_reader_language_unknown({}, o) : undefined;
  const publication = languages
    ? { ...book, caption: book.caption + ' · ' + (evidence ? name(evidence.tag) : languages) }
    : book;
  const unconfirmed = !!required && !evidence;
  const choices = chapterChoices(rows, publication, scope, direct ? [...earlier, direct] : earlier);
  const selected = choices.find((pick): pick is Picked => !!pick.href && pick.row.statement === statement);
  const chosen =
    selected && languages && !unconfirmed && (!anchor || !language.isError)
      ? { ...selected, ...(anchor ? { origin: anchor.origin } : {}), ...(evidence ? { language: evidence } : {}) }
      : undefined;
  // Offer only an actual neighbour of the verified placement, never a guess from a chapter number.
  const next = anchor && statement === anchor.seek.statement && !cursor && !before && !missing ? choices[1] : undefined;
  const limited = earlier.length >= maxCatchUp;
  const active = !!position || !!cursor;
  // First page clears the field. Keep it mounted while the new window loads so it retains focus.
  const resetting = position === '' && !page;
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
            {m.subject_book_language({}, o)} · {languages ?? m.subject_relation_loading({}, o)}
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
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ChoiceField
          wrap
          label={planCopy[locale].language}
          value={required}
          onValueChange={requireLanguage}
          items={[
            { value: '', label: m.library_copy_filter_any({}, o) },
            ...[...new Set([...tags, ...locales, 'zh', ...(required ? [required] : [])])].map((tag) => ({
              value: tag,
              label: name(tag) + ' · ' + tag,
            })),
          ]}
        />
        {unconfirmed && !language.isPending && <p role="status">{planCopy[locale].unconfirmed}</p>}
      </div>
      {!missing && (active || resetting || page?.next) && (
        <div className="flex flex-wrap items-center gap-2">
          {!anchor && (
            <ChapterJump
              locale={locale}
              active={active}
              requestedPosition={position}
              missing={!!position && !!page && printedChapterPosition(first?.position) !== position}
              jump={(value) => {
                select('');
                setCursor(null);
                setPosition(value ?? '');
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
          {next?.href && anchor && languages && !unconfirmed && !language.isError && (
            <Button
              type="button"
              variant="outline"
              className="ui-control h-auto max-w-full py-2 whitespace-normal"
              disabled={
                direct?.row.statement === next.row.statement ||
                earlier.some((row) => row.row.statement === next.row.statement)
              }
              onClick={() => {
                if (!next.href) return;
                select(next.row.statement);
                pick(
                  { ...next, href: next.href, origin: anchor.origin, ...(evidence ? { language: evidence } : {}) },
                  false,
                );
              }}
            >
              {m.manga_after_next({}, o)} · {next.caption}
            </Button>
          )}
          {limited && <p role="status">{m.manga_after_limit({}, o)}</p>}
        </>
      )}
    </div>
  );
}
