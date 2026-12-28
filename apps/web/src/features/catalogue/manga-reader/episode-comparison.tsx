import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQuery } from '@tanstack/react-query';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { readCatalogueChapterWindow } from '../../../books/reader/subject-contents-read';
import { m } from '../../../paraglide/messages.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { readAdaptation, type AdaptationRow } from './adaptation-read';
import { ChapterPicker } from './chapter-picker';
import { namedChoices, positionLabel, type Screen, type Picked } from './continuation-choices';

type Picker = Omit<ComponentProps<typeof ChapterPicker>, 'book' | 'anchor'>;
type Item = { statement: string };
type Window<T> = { items: T[]; next: string | null; episode?: string | undefined };

function Selection<T extends Item>({
  picker,
  label,
  empty,
  options,
  load,
  identify,
  render,
  reveal,
  buttons = false,
}: {
  picker: Picker;
  label: string;
  empty: string;
  options: object;
  load: (cursor: string | null, signal: AbortSignal) => Promise<Window<T> | null>;
  identify: (item: T) => string;
  render: (item: T, caption: string) => ReactNode;
  reveal?: (item: T) => string | undefined;
  buttons?: boolean;
}) {
  const [cursor, move] = useState<string | null>(null);
  const [value, select] = useState('');
  const o = { locale: picker.scope.locale };
  const query = useQuery({
    queryKey: ['manga-comparison', options, cursor, picker.generation],
    queryFn: async ({ signal }) => {
      const page = await load(cursor, signal);
      if (!page) throw new Error('Comparison unavailable');
      return page;
    },
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const page = query.isError ? undefined : query.data;
  const rows = page?.items ?? [];
  const entries = rows.map((row) => ({ row, label: identify(row) }));
  const peers = identityPeers(
    entries,
    (item) => item.row.statement,
    (item) => [item.label],
  );
  const choices = entries
    .map(({ row, label }) => ({
      row,
      value: row.statement,
      caption: peers.has(row.statement)
        ? label + ' · ' + shortenIdentifier(row.statement, peers.get(row.statement))
        : label,
    }))
    .map((item) => ({
      ...item,
      label: [item.caption, picker.titles && reveal?.(item.row)].filter(Boolean).join(' · '),
    }));
  const selected = choices.find((choice) => choice.value === value);
  function go(cursor: string | null) {
    select('');
    move(cursor);
  }
  return (
    <div className="min-w-0 space-y-3">
      {page?.episode && (
        <p>
          {m.screen_reader_episode_number({}, o)} · {page.episode}
        </p>
      )}
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        {query.isError ? (
          <div role="status" className="flex flex-wrap items-center gap-2">
            {m.subject_section_failed({}, o)}
            <Button type="button" variant="outline" onClick={() => void query.refetch()}>
              {m.subject_section_retry({}, o)}
            </Button>
          </div>
        ) : !page ? (
          <p role="status">{m.subject_relation_loading({}, o)}</p>
        ) : !choices.length ? (
          <p role="status">{page.next || cursor ? m.manga_reader_window_empty({}, o) : empty}</p>
        ) : buttons ? (
          <div className="min-w-0 space-y-1">
            <p className="font-medium">{label}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
              {choices.map((choice) => (
                <Button
                  type="button"
                  className="ui-control max-w-full whitespace-normal wrap-anywhere"
                  key={choice.value}
                  variant={value === choice.value ? 'default' : 'outline'}
                  aria-pressed={value === choice.value}
                  onClick={() => select(choice.value)}
                >
                  {choice.label}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="min-w-0 flex-1 basis-56">
            <ChoiceField
              wrap
              label={label}
              value={selected?.value ?? ''}
              onValueChange={select}
              items={[{ value: '', label: m.access_choose({}, o) }, ...choices]}
            />
          </div>
        )}
        {cursor && (
          <Button type="button" variant="ghost" onClick={() => go(null)}>
            {m.screen_episode_reader_start({}, o)}
          </Button>
        )}
        {page?.next && (
          <Button type="button" variant="outline" onClick={() => go(page.next)}>
            {m.manga_reader_next({}, o)}
          </Button>
        )}
      </div>
      {selected && <div key={selected.value}>{render(selected.row, selected.caption)}</div>}
    </div>
  );
}

function Editions({ id, picker, origin }: { id: string; picker: Picker; origin: NonNullable<Picked['origin']> }) {
  const { locale, context, spoiler } = picker.scope;
  const o = { locale };
  const options = { id, locale, context, spoiler, viewer: picker.viewer, inverse: true };
  const load = async (cursor: string | null, signal: AbortSignal) => {
    const page = await readCatalogueChapterWindow({ data: { ...options, cursor }, signal });
    if (!page) return null;
    const books = namedChoices(new Map(page.items.map((row) => [row.id, row.label])));
    return {
      next: page.next,
      items: page.items.map((row) => ({ ...row, book: books.find((book) => book.id === row.id)! })),
    };
  };
  return (
    <Selection
      picker={picker}
      options={options}
      label={m.manga_map_edition({}, o)}
      empty={m.book_catalogue_missing({}, o)}
      load={load}
      identify={(row) => row.book.caption + ' · ' + positionLabel(row, locale)}
      render={(row) => {
        const seek = { position: printedChapterPosition(row.position) ?? '~', subject: id, statement: row.statement };
        return <ChapterPicker book={row.book} {...picker} anchor={{ seek, origin }} />;
      }}
    />
  );
}

export function EpisodeComparison({ screen, picker }: { screen: Screen; picker: Picker }) {
  const { locale, context, spoiler, release, realm } = picker.scope;
  const o = { locale };
  const options = { id: screen.id, type: screen.type, viewer: picker.viewer, locale, context, spoiler, release };
  const endpoint = screen.type === 'schema:Episode' || screen.type === 'schema:Movie';
  const params = new URLSearchParams({ context });
  if (realm) params.set('realm', realm);
  const href = subjectViewHref(screen, locale, 'overview', params.toString());
  return (
    <Selection<AdaptationRow>
      reveal={(row) => row.title}
      options={options}
      picker={picker}
      buttons={endpoint}
      label={
        endpoint
          ? m.manga_map_sources({}, o)
          : screen.type === 'schema:TVSeason'
            ? m.manga_map_episode({}, o)
            : m.screen_episode_reader_title({}, o)
      }
      empty={endpoint ? m.manga_map_none({}, o) : m.screen_episode_reader_unsupported({}, o)}
      load={(cursor, signal) => readAdaptation({ data: { ...options, cursor }, signal })}
      identify={(row) => {
        const kind =
          row.type === 'schema:TVSeason'
            ? m.screen_episode_reader_season({}, o)
            : row.type === 'schema:Episode'
              ? m.screen_episode_reader_episode({}, o)
              : m.book_reader_chapter({}, o);
        const number = printedChapterPosition(row.number);
        if (!number) return kind + ' · ' + shortenIdentifier(row.statement);
        if (row.type === 'schema:Chapter') return m.atlas_reader_chapter({ chapter: row.number! }, o);
        return kind + ' · ' + m.screen_episode_position({}, o) + ' ' + row.number;
      }}
      render={(row, caption) => {
        if (row.type !== 'schema:Chapter')
          return (
            <EpisodeComparison
              screen={{ id: row.id, label: caption, caption: screen.caption + ' · ' + caption, type: row.type }}
              picker={picker}
            />
          );
        return (
          <div className="space-y-2">
            <p className="text-muted-foreground">{m.manga_map_limits({}, o)}</p>
            <details>
              <NativeDisclosureSummary className="text-primary">
                {m.screen_episode_reader_inspect({}, o)}
              </NativeDisclosureSummary>
              <a
                className="ui-touch-target flex items-center underline"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {screen.caption} · {m.books_catalogue_new_tab({}, o)}
              </a>
              {row.sources.map((url) => (
                <a
                  key={url}
                  className="ui-touch-target flex items-center underline"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {url}
                </a>
              ))}
            </details>
            <Editions
              id={row.id}
              picker={picker}
              origin={{
                id: screen.id,
                statement: row.statement,
                chapterId: row.id,
                caption: screen.caption,
                comparison: m.manga_map_from({ chapter: caption }, o),
                href,
              }}
            />
          </div>
        );
      }}
    />
  );
}
