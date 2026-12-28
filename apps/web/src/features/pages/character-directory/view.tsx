import { useId, useMemo, useState, type ReactNode } from 'react';
import { Cover, type CoverProps } from '@rezics/ui/cover';
import { cn } from '@rezics/ui/utils';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronRight, CircleHelp, List, Mars, Search, Venus } from 'lucide-react';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { choiceGroupClass, choiceItemClass, choiceToggleClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { characterTrailCopy } from '../../../books/reader/character-trail-copy';
import { coverSrc } from '../../../media/cover-src';
import { defaultReader, type Reader } from '../../../subject/reader';
import { DescriptionPassage } from '../subject-passage';
import { PlainLink, type PageLink } from '../shared';

export type CharacterFactValue = { text: string; href?: string; lang?: string; spoiler?: boolean };
export type CharacterDetail = {
  original?: string;
  originalLanguage?: string;
  facts: { property?: string; label: string; values: CharacterFactValue[]; stack?: boolean; sexual?: boolean }[];
  description?: { text: string; lang?: string };
};
export type WorkCharacter = CharacterDetail & {
  key: string;
  id: string;
  name: string;
  lang?: string;
  role: 'protagonists' | 'main' | 'side' | 'appearance' | 'other';
  identity?: string;
  level?: number;
  hasSpoilers?: boolean;
  summary?: { text: string; lang?: string };
  evidence?: ReactNode;
  chapters?: string | undefined;
  recap?: string | undefined;
  hint?: string;
  performances?: (CharacterFactValue & {
    languages?: string[];
    kind?: 'voice' | 'actor';
    creditedAs?: string;
    part?: string;
    role?: string;
    person?: string;
    statement?: string;
  })[];
  href: string;
  portrait: CoverProps['cover'] | false;
  portraitRatio?: NonNullable<CoverProps['ratio']>;
};

export type CharacterSpoilerLevel = Reader['spoilerLevel'];
const levels: readonly CharacterSpoilerLevel[] = [0, 1, 2];
const groups = ['protagonists', 'main', 'side', 'appearance', 'other'] as const;
const linkStyle =
  'rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

function CharacterFacts({ facts, link: Link }: { facts: CharacterDetail['facts']; link: PageLink }) {
  if (!facts.length) return null;
  return (
    <dl className="@container/facts grid min-w-0 grid-cols-2 gap-x-5 gap-y-1.5 text-sm leading-relaxed">
      {facts.map((fact, index) => {
        const wide =
          fact.stack || fact.values.length !== 1 || fact.values[0]!.text.length > 15 || fact.label.length > 15;
        return (
          <div
            key={index}
            className={cn(
              'grid min-w-0 grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] gap-x-2 @max-[26rem]/facts:grid-cols-[min(45%,5rem)_minmax(0,1fr)]',
              wide ? 'col-span-full' : '@max-[19rem]/facts:col-span-full',
              !wide && fact.label.length + fact.values[0]!.text.length > 19 && '@max-[26rem]/facts:col-span-full',
            )}
          >
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="min-w-0">
              {fact.values.map((entry, i) => {
                const Item = fact.stack ? 'div' : 'span';
                return (
                  <Item
                    key={i}
                    lang={entry.lang}
                    className={cn(
                      !fact.stack && 'inline-block max-w-full align-top',
                      entry.spoiler && 'text-muted-foreground',
                    )}
                  >
                    {!fact.stack && i > 0 && <span className="mx-1.5 text-muted-foreground">·</span>}
                    {entry.href ? (
                      <Link
                        className={linkStyle + ' underline decoration-current/30 hover:decoration-current'}
                        href={entry.href}
                      >
                        <bdi>{entry.text}</bdi>
                      </Link>
                    ) : (
                      <bdi>{entry.text}</bdi>
                    )}
                  </Item>
                );
              })}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Performances({ row, locale, link: Link }: { row: WorkCharacter; locale: string; link: PageLink }) {
  const o = { locale: locale as never };
  return (
    <dl className="min-w-0 text-sm">
      {row.performances?.map((credit, index) => (
        <div key={credit.statement ?? index} className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 leading-6">
          <dt className="text-muted-foreground">
            {credit.kind === 'actor' ? m.subject_character_actor({}, o) : m.subject_character_voice({}, o)}
          </dt>
          <dd
            data-character-performer={credit.person}
            data-performance={credit.statement}
            className="flex min-w-0 flex-wrap items-baseline gap-x-2"
          >
            {credit.href ? (
              <Link
                className={
                  linkStyle +
                  ' inline-flex min-h-8 items-center font-medium underline decoration-current/30 hover:decoration-current'
                }
                href={credit.href}
                lang={credit.lang}
              >
                <bdi>{credit.text}</bdi>
              </Link>
            ) : (
              <bdi lang={credit.lang}>{credit.text}</bdi>
            )}
            {credit.languages?.map((language) => (
              <bdi key={language} className="text-muted-foreground">
                {language}
              </bdi>
            ))}
            {credit.part && <bdi>{credit.part}</bdi>}
            {credit.role && <bdi>{credit.role}</bdi>}
            {credit.creditedAs && credit.creditedAs !== credit.text && (
              <span className="text-muted-foreground">
                {m.music_reader_credited_as({}, o)} <bdi>{credit.creditedAs}</bdi>
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CharacterRow({
  row,
  locale,
  suitability,
  link: Link,
  compact,
  roleLabel,
  match,
}: {
  row: WorkCharacter;
  locale: string;
  suitability: Reader['suitability'];
  link: PageLink;
  compact: boolean;
  roleLabel: string | undefined;
  match: CharacterDetail['facts'][number] | undefined;
}) {
  const o = { locale: locale as never };
  const SexIcon = row.identity === 'Sex: Male' ? Mars : row.identity === 'Sex: Female' ? Venus : CircleHelp;
  const biography = row.description ?? row.summary;
  const description = biography?.text.trim().replace(/[.。]$/u, '') === row.hint ? undefined : biography;
  const alias =
    !row.original && !compact
      ? row.facts.find(
          (fact) =>
            fact.property === 'schema:alternateName' &&
            fact.values.length === 1 &&
            !fact.values[0]!.href &&
            fact.values[0]!.text.length <= 40 &&
            fact.values[0]!.lang !== row.lang,
        )
      : undefined;
  const secondary = row.original ?? alias?.values[0]?.text;
  const facts = alias ? row.facts.filter((fact) => fact !== alias) : row.facts;
  const extended = !compact && (facts.length > 0 || !!description);
  const image = !!row.portrait;
  return (
    <li
      data-slot="character-directory-row"
      data-character={row.id}
      data-appearance={row.key}
      className="min-w-0 scroll-mt-32"
    >
      <article
        className={cn(
          'relative isolate grid min-w-0 items-start gap-x-4 wrap-anywhere @xl:gap-x-6',
          image ? 'grid-cols-[var(--portrait)_minmax(0,1fr)]' : 'grid-cols-1',
          image && (compact ? '[--portrait:3.5rem]' : '[--portrait:min(30%,7.5rem)] @xl:[--portrait:min(25%,12rem)]'),
          image &&
            'has-[[data-state=placeholder]]:block has-[[data-state=placeholder]]:space-y-3 has-[[data-state=placeholder]]:[--portrait:0px]',
          image && extended && '@xl:grid-rows-[auto_1fr]',
          extended || (image && !compact) ? 'gap-y-3 py-5 @xl:py-6' : 'py-2',
        )}
      >
        {row.portrait && (
          <div className={cn('min-w-0 has-[[data-state=placeholder]]:hidden', extended && '@xl:row-span-2')}>
            <Cover
              subject={{ id: row.id, title: row.name, types: ['wd:Q95074'] }}
              cover={row.portrait}
              src={coverSrc}
              suitability={suitability}
              size="fill"
              maxBlockSize={compact ? 70 : 260}
              ratio={row.portraitRatio ?? 'original'}
              decorative
              className="data-[state=withheld]:z-10"
              labels={{
                withheld: m.subject_cover_withheld({}, o),
                reveal: m.subject_cover_reveal({}, o),
                credit: m.subject_cover_credit({}, o),
                via: m.subject_cover_via({}, o),
              }}
            />
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <Link
                className={cn(
                  linkStyle,
                  compact
                    ? 'inline-flex min-h-10 items-center text-base font-semibold'
                    : 'text-xl leading-snug font-semibold tracking-tight @xl:text-[1.375rem]',
                  // Share the name's link with the portrait, keeping the cover reveal button above it.
                  image && 'after:absolute after:start-0 after:z-[2] after:w-[var(--portrait)]',
                  image &&
                    (compact
                      ? 'after:inset-y-2 after:max-h-[70px]'
                      : 'after:inset-y-5 after:max-h-[260px] @xl:after:inset-y-6'),
                )}
                href={row.href}
                lang={row.lang}
              >
                <bdi>{row.name}</bdi>
                {row.hint && <span className="sr-only"> · {row.hint}</span>}
              </Link>
              {secondary && (
                <bdi
                  lang={row.originalLanguage ?? alias?.values[0]?.lang}
                  className="text-sm font-normal text-muted-foreground"
                >
                  {secondary}
                </bdi>
              )}
              {roleLabel && <span className="text-sm font-normal text-muted-foreground">{roleLabel}</span>}
              {row.identity && (
                <span
                  role="img"
                  aria-label={row.identity}
                  title={row.identity}
                  className="self-center text-muted-foreground"
                >
                  <SexIcon aria-hidden className="size-4" />
                </span>
              )}
            </h3>
            {row.hint && <p className="mt-1 text-sm text-muted-foreground">{row.hint}</p>}
            {!!row.performances?.length && <Performances row={row} locale={locale} link={Link} />}
            {row.chapters && (
              <div className="flex flex-wrap items-center gap-x-4 text-sm font-medium">
                <Link href={row.chapters} className={cn(linkStyle, 'ui-touch-target inline-flex items-center gap-1')}>
                  {m.book_chapter_search_appearances({}, o)}
                  <span className="sr-only"> · {row.name}</span>
                  <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
                </Link>
                {row.recap && (
                  <Link href={row.recap} className={cn(linkStyle, 'ui-touch-target inline-flex items-center')}>
                    {characterTrailCopy[locale as Locale].recap}
                    <span className="sr-only"> · {row.name}</span>
                  </Link>
                )}
              </div>
            )}
            {match && <CharacterFacts facts={[match]} link={Link} />}
          </div>
          {row.evidence}
        </div>
        {extended && (
          <div
            className={cn(
              'relative z-[3] grid min-w-0 items-start gap-y-3',
              image
                ? 'col-span-full @xl:col-start-2'
                : description && facts.length > 0 && '@4xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @4xl:gap-x-10',
            )}
          >
            {description && (
              <div className="max-w-prose text-[0.9375rem] [&_p]:leading-relaxed">
                <DescriptionPassage text={description.text} language={description.lang} locale={locale} />
              </div>
            )}
            <CharacterFacts facts={facts} link={Link} />
          </div>
        )}
      </article>
    </li>
  );
}

type Result = { row: WorkCharacter; match?: CharacterDetail['facts'][number] };

function searchRows(rows: WorkCharacter[], query: string, locale: string, compact: boolean): Result[] {
  if (!query) return rows.map((row) => ({ row }));
  const matches = (value?: string) => value?.normalize('NFKC').toLocaleLowerCase(locale).includes(query);
  return rows.flatMap((row): Result[] => {
    const terms = [
      row.name,
      row.original,
      row.hint,
      row.identity,
      ...(row.performances?.flatMap((v) => [v.text, v.creditedAs, v.part, v.role, ...(v.languages ?? [])]) ?? []),
    ];
    if (terms.some(matches)) return [{ row }];
    for (const fact of row.facts) {
      const value = fact.values.find((entry) => matches(entry.text));
      if (value) return compact ? [{ row, match: { ...fact, values: [value], stack: true } }] : [{ row }];
    }
    return [];
  });
}

export function CharacterDirectory({
  characters,
  locale,
  reader = defaultReader,
  link: Link = PlainLink,
  castHref,
  attribution,
  empty,
  heading,
  windowSize,
  cursor = null,
}: {
  characters: (level: CharacterSpoilerLevel) => readonly WorkCharacter[];
  locale: string;
  reader?: Reader;
  link?: PageLink;
  castHref?: string | undefined;
  attribution?: ReactNode;
  empty?: ReactNode;
  heading?: ReactNode;
  windowSize?: number;
  cursor?: string | null;
}) {
  const controlId = useId();
  const [level, setLevel] = useState<CharacterSpoilerLevel>(reader.spoilerLevel);
  const [sexual, setSexual] = useState(false);
  const [compact, setCompact] = useState(false);
  const [search, setSearch] = useState({ cursor, query: '' });
  const query = search.cursor === cursor ? search.query : '';
  const setQuery = (text: string) => setSearch({ cursor, query: text });
  const visible = useMemo(() => characters(level), [characters, level]);
  // A recording has separate casts for each level. Live pages may have no gated material at all.
  const spoilers =
    windowSize === undefined ||
    visible.some((row) => row.level || row.hasSpoilers) ||
    (level < 2 && visible.length < windowSize && characters(2).length > visible.length);
  const o = { locale: locale as never };
  const groupLabels = {
    protagonists: [m.subject_character_protagonist({}, o), m.subject_character_protagonists({}, o)],
    main: [m.subject_character_main_character({}, o), m.subject_character_main_characters({}, o)],
    side: [m.subject_character_side_character({}, o), m.subject_character_side_characters({}, o)],
    appearance: [m.subject_character_appearance({}, o), m.subject_character_appearances({}, o)],
    other: [m.subject_character_other({}, o), m.subject_character_other_characters({}, o)],
  };
  const levelLabels = [
    m.settings_spoiler_0_title({}, o),
    m.settings_spoiler_1_title({}, o),
    m.settings_spoiler_2_title({}, o),
  ];
  const canFind = visible.length >= 6;
  const needle = canFind ? query.normalize('NFKC').trim().toLocaleLowerCase(locale) : '';
  const canCompact =
    visible.length > 1 &&
    visible.some((row) => row.portrait || row.description || row.summary || row.facts.some((f) => !f.sexual));
  const choices = visible.map((row) => (sexual ? row : { ...row, facts: row.facts.filter((f) => !f.sexual) }));
  const abbreviated = canCompact && compact;
  const matchesHere = searchRows(choices, needle, locale, abbreviated);
  const grouped = choices.some((row) => row.role !== 'other');
  const shortGroups = grouped && groups.every((role) => choices.filter((row) => row.role === role).length < 2);
  const simple =
    !grouped &&
    !matchesHere.some((result) => result.match) &&
    !choices.some(
      (row) =>
        row.portrait ||
        (!abbreviated && (row.description || row.summary || row.facts.length)) ||
        row.original ||
        row.performances?.length ||
        row.hint ||
        row.chapters ||
        row.evidence,
    );
  const textGrid =
    !grouped &&
    choices.length >= 4 &&
    choices.every(
      (row) => !row.portrait && !row.description && !row.summary && !row.performances?.length && row.facts.length <= 6,
    );
  const displayToggle = canCompact && (
    <Toggle
      variant="outline"
      className={choiceToggleClass}
      title={m.subject_character_compact({}, o)}
      pressed={compact}
      onPressedChange={setCompact}
    >
      <List aria-hidden />
      <span className={cn(!heading && canFind && '@max-md:sr-only', castHref && '@max-xs:sr-only')}>
        {m.subject_character_compact({}, o)}
      </span>
    </Toggle>
  );
  return (
    <div
      data-slot="character-directory"
      data-spoiler-level={level}
      className="@container min-w-0 [&>section:first-of-type]:mt-4 [&>div+div]:mt-3"
    >
      {heading && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          {heading}
          {(displayToggle || castHref) && (
            <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-1">
              {castHref && (
                <Link
                  href={castHref}
                  className={cn(linkStyle, 'ui-touch-target inline-flex items-center gap-1 text-sm font-medium')}
                >
                  {m.subject_cast({}, o)}
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              )}
              {displayToggle}
            </div>
          )}
        </div>
      )}
      {(spoilers || (!heading && canCompact) || canFind) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {spoilers && (
            <ToggleGroup
              aria-label={m.settings_spoiler_legend({}, o)}
              value={[String(level)]}
              onValueChange={(active) => {
                const next = levels.find((option) => String(option) === active[0]);
                if (next !== undefined && next !== level) {
                  setLevel(next);
                  setSexual(false);
                  setQuery('');
                }
              }}
              variant="outline"
              spacing={0}
              className={choiceGroupClass + ' max-sm:w-full max-sm:[&>button]:flex-1'}
            >
              {levels.map((option) => (
                <ToggleGroupItem
                  key={option}
                  value={String(option)}
                  className={choiceItemClass + ' text-balance max-sm:px-1!'}
                >
                  {levelLabels[option]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          {level > 0 && visible.some((row) => row.facts.some((fact) => fact.sexual)) && (
            <Toggle
              variant="outline"
              className={choiceToggleClass}
              pressed={sexual}
              onPressedChange={(active) => {
                setSexual(active);
                setQuery('');
              }}
            >
              {m.subject_character_sexual_traits({}, o)}
            </Toggle>
          )}
          {canFind && (
            <label className="relative min-w-0 grow basis-56 @3xl:ms-auto @3xl:max-w-sm">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                autoComplete="off"
                maxLength={128}
                className={cn('ui-touch-target ps-9', needle && 'pe-16')}
                aria-label={m.subject_character_find({}, o)}
                placeholder={m.subject_character_search({}, o)}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {needle && (
                <span
                  role="status"
                  className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground tabular-nums"
                >
                  {matchesHere.length} / {choices.length}
                </span>
              )}
            </label>
          )}
          {!heading && displayToggle}
        </div>
      )}
      {!visible.length &&
        (spoilers && level < 2 ? (
          <p className="mt-4" role="status">
            {m.subject_character_spoilers_hidden({}, o)}
          </p>
        ) : (
          (empty ?? <p role="status">{m.subject_relation_empty_page({}, o)}</p>)
        ))}
      {!!visible.length && !matchesHere.length && (
        <p className="mt-4" role="status">
          {m.subject_character_no_match({}, o)}
        </p>
      )}
      {groups.map((group) => {
        const rows = matchesHere.filter(({ row }) => row.role === group);
        if (!rows.length) return null;
        const title = groupLabels[group][rows.length === 1 ? 0 : 1];
        const headingId = controlId + '-' + group;
        return (
          <section
            key={group}
            aria-labelledby={grouped && !shortGroups ? headingId : undefined}
            data-character-group={group}
            className="min-w-0 border-t border-border"
          >
            {grouped && !shortGroups && (
              <h2 id={headingId} className="pt-4 text-lg font-semibold tracking-tight">
                {title}
              </h2>
            )}
            <ul
              className={
                simple
                  ? 'grid min-w-0 grid-cols-2 gap-x-6 @xl:grid-cols-3 [&>li]:border-b [&>li]:border-border'
                  : textGrid
                    ? 'grid min-w-0 gap-x-10 @4xl:grid-cols-2 @4xl:[&>li>article]:py-5 [&>li]:border-b [&>li]:border-border'
                    : 'min-w-0 divide-y divide-border'
              }
            >
              {rows.map(({ row, match }) => (
                <CharacterRow
                  key={level + row.key}
                  row={row}
                  match={match}
                  roleLabel={shortGroups ? title : undefined}
                  locale={locale}
                  suitability={reader.suitability}
                  link={Link}
                  compact={simple || abbreviated}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {attribution && <div className="mt-6">{attribution}</div>}
    </div>
  );
}
