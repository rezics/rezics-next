import type { ReactNode } from 'react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { KernelClient } from '@rezics/client';
import type { CalendarDate } from '@rezics/filter';
import { pickText } from '@rezics/composition';
import {
  Cover,
  fallbackListFactProperties,
  sharedRatio,
  type CoverRatio,
  type ListPresentation,
} from '@rezics/ui/cover';
import { editionCues } from '../features/pages/catalogue-list-context/editions';
import { catalogueText } from '../features/pages/catalogue-list-context/model';
import { admittedCatalogueWorkId } from '../features/feed/home-work-library/contract';
import { WorkLibraryAction } from '../features/feed/home-work-library/action';
import { SearchResultRow } from '@rezics/ui/search-result';
import { MetaLine, metaText } from '@rezics/ui/meta-line';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ItemDescription } from '@rezics/ui/shadcn/item';
import { BookLength } from '../subject/book-length';
import { PublicRatingFigure } from '../features/pages/public-rating-figure';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject, type SubjectSummary } from '../media/summary';
import { assetFormatName } from '../features/catalogue/asset-codes';
import { AssetVisual, assetIdentity, type AssetIdentity } from './asset-result';
import { ResultAnalysis } from './result-analysis';
import { m } from '../paraglide/messages.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { pickResultAliases } from './result-aliases';
import { hitCalendarDate, releaseDateText } from './release-search-date';
import { matchEvidenceSchema, type MatchEvidence } from './match-evidence';
import * as v from 'valibot';
import { resultDateFact, resultFactLabel, resultPreview, type ResultFactDefinitions } from './work-context/facts';

type NativeHit = Extract<
  NonNullable<Awaited<ReturnType<KernelClient['subjects']['$search']['post']>>['data']>,
  { subjects: unknown }
>['subjects'][number];
export type Fact = NonNullable<NativeHit['facts']>[string][number];

export type SubjectHit = {
  id: string;
  type: string;
  labels: Record<string, string>;
  summary?: SubjectSummary;
  facts?: Record<string, Fact[]>;
  /** An optional presentation already resolved from the release read by the caller. */
  listPresentation?: ListPresentation;
  matchEvidence?: NativeHit['matchEvidence'];
};
export type ResultHit = SubjectHit & {
  descriptions?: Record<string, string>;
  aliases?: Record<string, string[]>;
  figure?: NativeHit['figure'];
  storyOverlay?: boolean;
};

export function localizedLabel(labels: Record<string, string>, locale: string): { text: string; lang?: string } {
  const picked = pickText(labels, locale);
  return { text: picked.text, ...(picked.lang ? { lang: picked.lang } : {}) };
}

export function hitYear(facts: SubjectHit['facts'], properties?: readonly string[]): number | undefined {
  return hitCalendarDate(facts, properties)?.year;
}

export function yearText(year: number, locale: string): string {
  return new Intl.NumberFormat(locale, { useGrouping: false }).format(year);
}

export function SubjectMeta({
  type,
  year,
  date,
  dateLabel,
  locale,
  className,
}: {
  type: { text: string; lang?: string | undefined };
  year: number | undefined;
  date?: CalendarDate | undefined;
  dateLabel?: { text: string; lang?: string | undefined } | undefined;
  locale: string;
  className?: string;
}) {
  const recordedDate = date ?? (year === undefined ? undefined : { year });
  const dateText = recordedDate && releaseDateText(recordedDate, locale);
  if (!type.text && !dateText) return null;
  return (
    <span className={className}>
      <MetaLine
        items={[
          type.text ? <span lang={type.lang}>{type.text}</span> : null,
          dateText ? (
            <span>
              {dateLabel?.text ? <span lang={dateLabel.lang}>{dateLabel.text}: </span> : null}
              <span data-slot={recordedDate?.month === undefined ? 'year' : 'date'}>{dateText}</span>
            </span>
          ) : null,
        ]}
      />
    </span>
  );
}

/** One ratio for suggestion thumbnails; search result covers retain each subject type's own ratio. */
export function listRatio(hits: readonly SubjectHit[]): CoverRatio {
  return sharedRatio(hits.map((hit) => coverSubject(hit.id, '', hit.summary, hit.type)));
}

export type ResultPresentation = {
  /** Only a named, currently applied type may replace a repeated row label. */
  scopeType?: string | undefined;
  librarySignedIn?: boolean | undefined;
  locale: string;
  hitTypes: Record<string, Record<string, string>>;
  yearProperties: readonly string[];
  factDefinitions?: ResultFactDefinitions | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  /** Optional adapter for an already available release presentation; it performs no reads. */
  listPresentationFor?: ((types: readonly string[]) => ListPresentation | undefined) | undefined;
};

function evidenceFieldLabel(field: 'title' | 'alias' | 'description', locale: string): string {
  const options = { locale: locale as never };
  switch (field) {
    case 'title':
      return m.search_match_title({}, options);
    case 'alias':
      return m.search_match_alias({}, options);
    case 'description':
      return m.search_match_description({}, options);
  }
}

type MatchReason = Extract<MatchEvidence, { state: 'current' }>['reasons'][number];

function currentReasons(evidence: MatchEvidence | undefined, id?: string): MatchReason[] {
  if (evidence?.state !== 'current') return [];
  const parsed = v.safeParse(matchEvidenceSchema, evidence);
  if (!parsed.success || parsed.output.state !== 'current' || (id && parsed.output.source.id !== id)) return [];
  return parsed.output.reasons;
}

function highlight(reason: MatchReason) {
  const pieces = [];
  let offset = 0;
  for (const span of reason.spans) {
    if (offset < span.start) pieces.push(reason.text.slice(offset, span.start));
    pieces.push(
      <mark key={`${span.start}:${span.end}`} className="bg-transparent font-bold text-foreground">
        {reason.text.slice(span.start, span.end)}
      </mark>,
    );
    offset = span.end;
  }
  if (offset < reason.text.length) pieces.push(reason.text.slice(offset));
  return pieces;
}

export function MatchEvidenceView({ evidence, locale }: { evidence: MatchEvidence | undefined; locale: string }) {
  return <MatchReasons reasons={currentReasons(evidence)} locale={locale} />;
}

function MatchReasons({
  reasons,
  locale,
  primaryInline = false,
}: {
  reasons: MatchReason[];
  locale: string;
  primaryInline?: boolean;
}) {
  if (!reasons.length) return null;
  const options = { locale: locale as never };
  const primary = primaryInline ? undefined : reasons[0];
  const more = primary ? reasons.slice(1) : reasons;
  const renderReason = (reason: MatchReason, index: number) => (
    <span key={`${reason.field}:${reason.language}:${index}`}>
      <span className="font-medium" lang={locale}>
        {evidenceFieldLabel(reason.field, locale)}:
      </span>{' '}
      <span lang={reason.language} dir="auto">
        {highlight(reason)}
      </span>
    </span>
  );
  return (
    <div data-slot="search-match-evidence" className="mt-1 min-w-0 text-sm text-muted-foreground">
      {primary ? <p data-slot="search-match-primary">{renderReason(primary, 0)}</p> : null}
      {more.length ? (
        <details>
          <NativeDisclosureSummary className="w-fit cursor-pointer content-center rounded-sm font-medium hover:text-foreground">
            {m.search_match_explanation({}, options)}
          </NativeDisclosureSummary>
          <ul className="list-inside list-disc space-y-1 pb-2">
            {more.map((reason, index) => (
              <li key={`${reason.field}:${reason.language}:${index}`}>{renderReason(reason, index + 1)}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function resultDescription(hit: ResultHit, locale: string) {
  const selected = hit.summary?.id === hit.id && hit.summary.type === hit.type ? hit.summary.description : undefined;
  return selected ? { text: selected.value, lang: selected.language } : localizedLabel(hit.descriptions ?? {}, locale);
}

/** Compare only the labels a reader actually sees in this window. Never merge hits by name. */
export function resultTitles(
  hits: readonly ResultHit[],
  presentation: Pick<ResultPresentation, 'locale' | 'yearProperties' | 'factDefinitions' | 'listPresentationFor'>,
) {
  const { locale, yearProperties } = presentation;
  const seen = new Set<string>();
  const repeated = new Set<string>();
  const assets = [];
  const editions = [];
  const books = [];
  for (const hit of hits) {
    const label = localizedLabel(hit.labels, locale);
    const title = label.text || m.subject_value_unlabelled({}, { locale: locale as never });
    if (seen.has(title)) repeated.add(title);
    seen.add(title);
    const asset = assetIdentity(hit);
    if (asset) assets.push({ ...asset, title });
    if (hit.type !== 'bf:Instance' && hit.type !== 'schema:Book') continue;
    const date = resultDateFact(hit.facts, yearProperties)?.date;
    const description = resultDescription(hit, locale);
    if (hit.type === 'schema:Book') {
      const preview = resultPreview(hit, title, presentation);
      const authors = preview.facts.filter((fact) => fact.property === 'schema:author' && fact.id);
      const publication = date
        ? releaseDateText(date, locale)
        : preview.facts.find((fact) => fact.property === 'schema:datePublished')?.text;
      const credit = metaText([...authors.map((author) => author.text), publication]);
      const note = description.text.trim();
      books.push({ id: hit.id, title, credit, preview, note: note && note !== title ? catalogueText(note) : '' });
      continue;
    }
    editions.push({
      id: hit.id,
      title,
      date: date && releaseDateText(date, locale),
      description: (description.lang ?? locale) === (label.lang ?? locale) ? description.text : undefined,
    });
  }
  const peers = identityPeers(
    books,
    (book) => book.id,
    (book) => [book.title, book.credit],
  );
  const tied = identityPeers(
    books,
    (book) => book.id,
    (book) => [book.title, book.credit, book.note],
  );
  const works = new Map(
    books.map(({ id, credit, preview, note }) => {
      const matches = tied.get(id);
      const short = matches ? shortenIdentifier(id, matches) : undefined;
      const cue = metaText([credit, !matches && (!credit || peers.has(id)) && note, short]);
      return [id, { preview, cue, short }] as const;
    }),
  );
  const workTitles = new Set(books.map(({ title }) => title));
  const sharedTitles = new Set(editions.filter(({ title }) => workTitles.has(title)).map(({ title }) => title));
  const assetPeers = identityPeers(
    assets,
    (asset) => asset.id,
    (asset) => [asset.title, asset.type, asset.version ?? ''],
  );
  return { repeated, editions: editionCues(editions), works, sharedTitles, assetPeers };
}

/** Supplies localized subject data and destinations to the shared Search result layout. */
export function ResultRow({
  as = 'li',
  titles,
  librarySignedIn,
  scopeType,
  entry,
  hit,
  inspectAsset,
  details,
  locale,
  hitTypes,
  yearProperties,
  factDefinitions,
  listPresentationFor,
  subjectHrefFor,
}: ResultPresentation & {
  titles?: ReturnType<typeof resultTitles>;
  entry?: 'present' | 'absent' | 'unavailable' | undefined;
  hit: ResultHit;
  as?: 'li' | 'div';
  inspectAsset?: ((asset: AssetIdentity, title: string, href: string) => ReactNode) | undefined;
  details?: (identity: ReactNode) => ReactNode;
}) {
  const label = localizedLabel(hit.labels, locale);
  const title = label.text || m.subject_value_unlabelled({}, { locale: locale as never });
  const work = admittedCatalogueWorkId(hit);
  const subjectLink =
    subjectHrefFor?.({ id: hit.id, label: title }) ?? subjectHref({ id: hit.id, label: title }, locale).href;
  const typeName = localizedLabel(Object.hasOwn(hitTypes, hit.type) ? (hitTypes[hit.type] ?? {}) : {}, locale);
  const description = resultDescription(hit, locale);
  const dateFact = resultDateFact(hit.facts, yearProperties);
  const date = dateFact?.date;
  const dateLabel = dateFact && resultFactLabel(dateFact.property, factDefinitions, locale);
  const edition = hit.type === 'bf:Instance' ? titles?.editions.get(hit.id) : undefined;
  const book = hit.type === 'schema:Book' ? titles?.works.get(hit.id) : undefined;
  const repeated = titles?.repeated.has(title);
  const messageOptions = { locale: locale as never };
  const shelfTarget = titles?.sharedTitles.has(title)
    ? book
      ? m.discovery_work_context_kind_work({}, messageOptions)
      : edition
        ? m.content_edition_heading({}, messageOptions)
        : undefined
    : undefined;
  const asset = assetIdentity(hit);
  const rowType = asset
    ? {
        text:
          asset.type === 'rezics:AssetVersion'
            ? [m.rw_catalogue_asset_version({}, messageOptions), asset.version].filter(Boolean).join(' ')
            : m.rw_catalogue_asset({}, messageOptions),
        lang: locale,
      }
    : scopeType === hit.type && (!repeated || book)
      ? { text: '' }
      : typeName;
  const peers = asset && titles?.assetPeers.get(hit.id);
  const short = peers ? shortenIdentifier(hit.id, peers) : (book?.short ?? edition?.short);
  const literary = hit.type === 'schema:Book' || hit.type === 'bf:Instance';
  const distinguish = !literary && repeated && Boolean(rowType.text || date || short);
  const choice = repeated
    ? metaText([
        title,
        rowType.text,
        book?.cue,
        !book && date && releaseDateText(date, locale),
        edition?.cue,
        edition?.short,
        asset && short,
      ])
    : undefined;
  const identity = (
    <SubjectMeta
      className="min-w-0"
      type={rowType}
      year={date?.year}
      date={date}
      dateLabel={dateLabel}
      locale={locale}
    />
  );
  const cover = coverOf(hit.summary);
  const inspection = asset && inspectAsset?.(asset, choice ?? title, subjectLink);
  const {
    subject,
    listPresentation,
    facts: previewFacts,
    lengths,
  } = book?.preview ??
  resultPreview(hit, title, {
    locale,
    yearProperties,
    factDefinitions,
    listPresentationFor,
  });
  const facts = asset?.version ? previewFacts.filter((fact) => fact.property !== 'rezics:versionLabel') : previewFacts;
  const format = asset?.format ? assetFormatName(asset.format) : undefined;
  const badgeProperties = fallbackListFactProperties(subject.types) ?? [];
  const hasParent = hit.type === 'bf:Instance' && facts.some((fact) => fact.property === 'schema:exampleOfWork');
  const factItems = facts.map((fact, index) => (
    <span
      key={index}
      lang={fact.sameWorkTitle ? locale : fact.lang}
      dir="auto"
      data-property={fact.property}
      title={format && fact.property === 'schema:encodingFormat' ? (asset?.format ?? undefined) : undefined}
      className={
        badgeProperties.includes(fact.property) ? 'rounded-sm bg-muted px-1.5 py-0.5 text-xs tabular-nums' : undefined
      }
    >
      {!(asset && (fact.property === 'rezics:assetKind' || fact.property === 'schema:encodingFormat')) &&
      !fact.sameWorkTitle &&
      facts.findIndex((value) => value.property === fact.property) === index &&
      fact.propertyLabel.text ? (
        <span lang={fact.propertyLabel.lang} className={hasParent ? 'max-sm:block' : undefined}>
          {fact.propertyLabel.text}
          <span className={hasParent ? 'max-sm:hidden' : undefined}>: </span>
        </span>
      ) : null}
      {fact.id ? (
        <a
          data-result-subject={hit.id}
          aria-label={
            fact.sameWorkTitle
              ? m.library_entry_reading_open_work_named({ title }, { locale: locale as never })
              : undefined
          }
          className="ui-touch-target inline-flex min-h-8 max-w-full items-center rounded-sm text-start font-medium wrap-anywhere text-destination underline decoration-destination/50 underline-offset-4 hover:decoration-current"
          href={
            subjectHrefFor?.({ id: fact.id, label: fact.text }) ??
            subjectHref({ id: fact.id, label: fact.text }, locale).href
          }
        >
          {fact.sameWorkTitle ? m.library_entry_reading_open_work({}, { locale: locale as never }) : fact.text}
        </a>
      ) : fact.property === 'schema:encodingFormat' && format ? (
        <>
          {format}
          {!inspection && <span className="sr-only"> · {asset?.format}</span>}
        </>
      ) : (
        fact.text
      )}
    </span>
  ));
  const compactAsset = asset && !distinguish && !details && !short;
  if (compactAsset) factItems.unshift(<span key="asset">{identity}</span>);
  const pickedAliases = pickResultAliases(hit.aliases, locale);
  const aliasLanguage = pickedAliases?.language;
  const aliases = pickedAliases?.aliases.filter((alias) => alias !== title);
  const reasons = currentReasons(hit.matchEvidence, hit.id);
  // Highlight only exact, same-language text. Translated and partial excerpts keep their own context.
  const titleMatch = reasons.find(
    (reason) => reason.field === 'title' && reason.language === label.lang && reason.text === label.text,
  );
  const descriptionMatch = reasons.find(
    (reason) =>
      reason.field === 'description' && reason.language === description.lang && reason.text === description.text,
  );
  const aliasMatches = reasons.filter(
    (reason) => reason.field === 'alias' && reason.language === aliasLanguage && aliases?.includes(reason.text),
  );
  // A translated title can have several printings with the same date and credits.
  const printing = repeated && edition?.cue === description.text.trim();
  const descriptionView = description.text ? (
    <ItemDescription lang={description.lang} dir="auto" className="text-start">
      {descriptionMatch ? highlight(descriptionMatch) : description.text}
    </ItemDescription>
  ) : null;
  const preview = printing ? null : descriptionView;
  const remaining = reasons.filter(
    (reason) => reason !== titleMatch && reason !== descriptionMatch && !aliasMatches.includes(reason),
  );
  const artwork = (
    <Cover
      subject={subject}
      cover={cover}
      src={coverSrc}
      size="fill"
      decorative
      {...(listPresentation ? { listPresentation } : {})}
    />
  );
  const visual = (
    <div
      data-slot="member-list-row-cover"
      className={listPresentation?.imageAspect === 'landscape' ? 'w-32 sm:w-48' : 'w-[72px] sm:w-24'}
    >
      {artwork}
    </div>
  );
  return (
    <SearchResultRow
      as={as}
      title={titleMatch ? highlight(titleMatch) : title}
      titleLabel={choice ?? (titleMatch ? title : undefined)}
      titleContext={
        distinguish ? (
          <div className="mb-1 text-sm font-medium text-muted-foreground">
            {identity}
            {short && <bdi className={rowType.text || date ? 'ms-2' : undefined}>{short}</bdi>}
          </div>
        ) : null
      }
      titleLang={label.lang}
      href={subjectLink}
      forceOverlay={hit.storyOverlay ?? false}
      visual={asset ? <AssetVisual kind={asset.kind}>{cover && visual}</AssetVisual> : visual}
      matchEvidence={
        remaining.length ? (
          <MatchReasons reasons={remaining} locale={locale} primaryInline={remaining[0] !== reasons[0]} />
        ) : null
      }
      metadata={
        printing ||
        (!distinguish && (rowType.text || date !== undefined || short)) ||
        details ||
        aliases?.length ||
        facts.length > 0 ||
        lengths.length > 0 ? (
          <>
            <div className="flex min-w-0 items-center gap-x-2 empty:hidden">
              {!distinguish && !compactAsset && identity}
              {!distinguish && short && <bdi>{short}</bdi>}
              {details?.(
                <div className="flex min-w-0 items-center gap-3 border-b pb-3">
                  {cover && <div className="w-16 shrink-0">{artwork}</div>}
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <h3 lang={label.lang} dir="auto" className="text-lg leading-snug font-semibold">
                      {title}
                    </h3>
                    {typeName.text && (
                      <p lang={typeName.lang} className="text-sm text-muted-foreground">
                        {typeName.text}
                      </p>
                    )}
                    {description.text && (
                      <p lang={description.lang} dir="auto" className="line-clamp-2 text-sm">
                        {description.text}
                      </p>
                    )}
                  </div>
                </div>,
              )}
            </div>
            {printing && descriptionView}
            {factItems.length > 0 ? (
              <p data-slot="member-list-row-facts">
                {hasParent ? (
                  <span className="flex flex-wrap items-baseline gap-x-4 [&>span]:min-w-0">{factItems}</span>
                ) : (
                  <MetaLine className="flex flex-wrap items-baseline gap-x-1 [&>span]:min-w-0" items={factItems} />
                )}
              </p>
            ) : null}
            <BookLength lengths={lengths} />
            {aliases?.length ? (
              <p data-slot="search-result-aliases" lang={aliasLanguage} dir="auto" className="line-clamp-2">
                {aliases.map((alias, index) => {
                  const match = aliasMatches.find((reason) => reason.text === alias);
                  return (
                    <span key={index}>
                      {index > 0 ? ' · ' : null}
                      {match ? highlight(match) : alias}
                    </span>
                  );
                })}
              </p>
            ) : null}
          </>
        ) : null
      }
      preview={
        inspection ? (
          <>
            {preview}
            {inspection}
          </>
        ) : (
          preview
        )
      }
      trailing={
        (work && librarySignedIn !== undefined) || hit.figure ? (
          <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
            {hit.figure ? <PublicRatingFigure figure={hit.figure} locale={locale} /> : null}
            {work && librarySignedIn !== undefined ? (
              <WorkLibraryAction
                title={choice ?? title}
                href={librarySignedIn ? subjectLink : subjectHref({ id: work, label: title }, locale).href}
                locale={locale}
                signedIn={librarySignedIn}
                entry={entry}
                shelf={{ options: m.search_shelf_options({}, messageOptions), target: shelfTarget }}
              />
            ) : null}
          </div>
        ) : null
      }
    />
  );
}

export function ResultList({
  hits,
  analysis,
  ...presentation
}: ResultPresentation & { hits: readonly ResultHit[]; analysis?: boolean }) {
  const titles = resultTitles(hits, presentation);
  return (
    <>
      {analysis && <ResultAnalysis hits={hits} {...presentation} />}
      <ul role="list" className="space-y-1">
        {hits.map((hit) => (
          <li key={`${hit.type}:${hit.id}`} tabIndex={-1} data-search-hit={hit.id}>
            <ResultRow hit={hit} {...presentation} as="div" titles={titles} />
          </li>
        ))}
      </ul>
    </>
  );
}
