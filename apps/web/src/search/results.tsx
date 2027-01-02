import { WorkByline } from '../features/feed/work-byline';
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
import { isDistributionResult, resultDescription, resultTitles } from './result-titles';
import { admittedCatalogueWorkId } from '../features/feed/home-work-library/catalogue';
import { WorkLibraryAction, type WorkShelfEntry } from '../features/feed/home-work-library/action';
import { useResultShelfEntries } from './result-shelf-entries';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { FeedRows } from '../features/feed/feed-results';
import { ResourceMoreActions } from '../report/content-actions';
import { MetaLine, metaText } from '@rezics/ui/meta-line';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { BookResultFooter, bookResultTags } from './book-result-tags';
import { PublicRatingFigure } from '../features/pages/public-rating-figure';
import { coverSrc } from '../media/cover-src';
import { VideoListPoster } from '../video/summary';
import { coverOf, coverSubject, type SubjectSummary } from '../media/summary';
import { assetFormatName } from '../features/catalogue/asset-codes';
import { AssetVisual, assetIdentity, type AssetIdentity } from './asset-result';
import { ResultAnalysis } from './result-analysis';
import { m } from '../paraglide/messages.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { pickResultAliases } from './result-aliases';
import { releaseDateText } from './release-search-date';
import { matchEvidenceSchema, type MatchEvidence } from './match-evidence';
import * as v from 'valibot';
import { resultFactLabel, resultPreview, type ResultFactDefinitions } from './work-context/facts';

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
  bookTags?: NativeHit['bookTags'];
  editionDetails?: NativeHit['editionDetails'];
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

export function yearText(year: number, locale: string): string {
  return new Intl.NumberFormat(locale, { useGrouping: false }).format(year);
}

export function SubjectMeta({
  type,
  year,
  date,
  dateLabel,
  compactDate,
  locale,
  className,
}: {
  type: { text: string; lang?: string | undefined };
  year: number | undefined;
  date?: CalendarDate | undefined;
  dateLabel?: { text: string; lang?: string | undefined } | undefined;
  compactDate?: boolean;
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
              {dateLabel?.text && (
                <span lang={dateLabel.lang} className={compactDate ? 'sr-only' : undefined}>
                  {dateLabel.text}
                  {': '}
                </span>
              )}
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
  publicationRange?: boolean | undefined;
  ratingOrder?: boolean | undefined;
  matchedBookTagIds?: readonly string[] | undefined;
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

function highlight(reason: MatchReason, offset = 0) {
  const pieces = [];
  for (const span of reason.spans) {
    if (offset < span.start) pieces.push(reason.text.slice(offset, span.start));
    pieces.push(
      <mark
        key={`${span.start}:${span.end}`}
        className="rounded-xs bg-destination/10 font-semibold break-keep text-foreground"
      >
        {reason.text.slice(span.start, span.end)}
      </mark>,
    );
    offset = span.end;
  }
  if (offset < reason.text.length) pieces.push(reason.text.slice(offset));
  return pieces;
}

/** Keep the first verified span in the narrow two-line preview, even late in the synopsis. */
function descriptionExcerpt(reason: MatchReason, source: string) {
  const at = source.indexOf(reason.text);
  // A repeated fragment has no source offset. Do not invent which occurrence matched.
  if (at !== source.lastIndexOf(reason.text)) return highlight(reason);
  const first = at + reason.spans[0]!.start;
  const words = new Intl.Segmenter(undefined, { granularity: 'word' });
  const prefix = source.slice(Math.max(0, first - 24), first);
  const boundary = Array.from(words.segment(prefix)).find(
    ({ index, isWordLike }) => isWordLike && prefix.length - index <= 10,
  );
  const start = first <= 10 ? 0 : boundary ? first - prefix.length + boundary.index : first;
  const spans = reason.spans.map(({ start, end }) => ({ start: at + start, end: at + end }));
  return (
    <>
      {start > 0 && '…'}
      {highlight({ ...reason, text: source, spans }, start)}
    </>
  );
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

/** Supplies localized subject data and destinations to the shared Search result layout. */
export function ResultRow({
  as = 'li',
  titles,
  librarySignedIn,
  scopeType,
  publicationRange,
  ratingOrder,
  matchedBookTagIds,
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
  entry?: WorkShelfEntry | undefined;
  hit: ResultHit;
  as?: 'li' | 'div';
  inspectAsset?: ((asset: AssetIdentity, title: string, href: string) => ReactNode) | undefined;
  details?: (identity: ReactNode) => ReactNode;
}) {
  const label = localizedLabel(hit.labels, locale);
  const title = label.text || m.subject_value_unlabelled({}, { locale: locale as never });
  const work = admittedCatalogueWorkId(hit);
  const canonical = subjectHref({ id: hit.id, label: title }, locale).href;
  const subjectLink = subjectHrefFor?.({ id: hit.id, label: title }) ?? canonical;
  const typeName = localizedLabel(Object.hasOwn(hitTypes, hit.type) ? (hitTypes[hit.type] ?? {}) : {}, locale);
  const description = resultDescription(hit, locale);
  const edition = hit.type === 'bf:Instance' ? titles?.editions.get(hit.id) : undefined;
  const book = hit.type === 'schema:Book' ? titles?.works.get(hit.id) : undefined;
  const repeated = titles?.repeated.has(title);
  const distribution = isDistributionResult(hit.type);
  const release = titles?.releases.get(hit.id);
  const {
    subject,
    listPresentation,
    facts: previewFacts,
    lengths,
    dateFact,
  } = book?.preview ??
  edition?.preview ??
  resultPreview(hit, title, {
    locale,
    yearProperties,
    factDefinitions,
    listPresentationFor,
  });
  const routinePublication =
    hit.type === 'schema:Book' && dateFact?.property === 'schema:datePublished' && !repeated && !publicationRange;
  const date = routinePublication ? undefined : dateFact?.date;
  const dateLabel = dateFact && resultFactLabel(dateFact.property, factDefinitions, locale);
  const messageOptions = { locale: locale as never };
  const shelfTarget = book?.target ?? edition?.target;
  const asset = assetIdentity(hit);
  const rowType = asset
    ? {
        text:
          asset.type === 'rezics:AssetVersion'
            ? [m.rw_catalogue_asset_version({}, messageOptions), asset.version].filter(Boolean).join(' ')
            : m.rw_catalogue_asset({}, messageOptions),
        lang: locale,
      }
    : !typeName.text && shelfTarget
      ? { text: shelfTarget, lang: locale }
      : release === undefined && scopeType === hit.type && (!repeated || book || edition)
        ? { text: '' }
        : typeName;
  const peers = asset ? titles?.assetPeers.get(hit.id) : titles?.releasePeers.get(hit.id);
  const short = peers ? shortenIdentifier(hit.id, peers) : (book?.short ?? edition?.short);
  const literary = hit.type === 'schema:Book' || hit.type === 'bf:Instance';
  const bookLayout = literary || hit.type === 'schema:BookSeries';
  const distinguish = !literary && !distribution && repeated && Boolean(rowType.text || date || short);
  const choice = repeated || release !== undefined
    ? metaText([
        title,
        rowType.text,
        book?.cue ?? edition?.cue ?? release ?? (date && releaseDateText(date, locale)),
        peers && short,
      ])
    : undefined;
  const identity = (
    <SubjectMeta
      className="min-w-0"
      type={rowType}
      year={date?.year}
      date={date}
      dateLabel={dateLabel}
      compactDate={(hit.type === 'bf:Instance' || distribution) && dateFact?.property === 'schema:datePublished'}
      locale={locale}
    />
  );
  const cover = coverOf(hit.summary);
  const inspection = asset && inspectAsset?.(asset, choice ?? title, subjectLink);
  const facts = asset?.version ? previewFacts.filter((fact) => fact.property !== 'rezics:versionLabel') : previewFacts;
  const format = asset?.format ? assetFormatName(asset.format) : undefined;
  const badgeProperties = fallbackListFactProperties(subject.types) ?? [];
  const factView = (fact: (typeof facts)[number], index: number) => (
    <span
      key={index}
      lang={fact.sameWorkTitle ? locale : fact.lang}
      dir="auto"
      data-property={fact.property}
      title={format && fact.property === 'schema:encodingFormat' ? (asset?.format ?? undefined) : undefined}
      className={
        !bookLayout && badgeProperties.includes(fact.property)
          ? 'rounded-sm bg-muted px-1.5 py-0.5 text-xs tabular-nums'
          : undefined
      }
    >
      {!(asset && (fact.property === 'rezics:assetKind' || fact.property === 'schema:encodingFormat')) &&
      !fact.sameWorkTitle &&
      facts.findIndex((value) => value.property === fact.property) === index &&
      fact.propertyLabel.text ? (
        <span
          lang={fact.propertyLabel.lang}
          className={
            bookLayout &&
            (fact.property === 'schema:author' || fact.property === 'schema:genre' || fact.property === 'wdt:P437')
              ? 'sr-only'
              : undefined
          }
        >
          {fact.propertyLabel.text}
          {': '}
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
          className={
            bookLayout
              ? 'rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring'
              : 'ui-touch-target inline-flex min-h-8 max-w-full items-center rounded-sm text-start font-medium wrap-anywhere text-destination underline decoration-destination/50 underline-offset-4 hover:decoration-current'
          }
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
  );
  const authors: { text: string; content: ReactNode }[] = [];
  const factItems: ReactNode[] = [];
  const editionCredits: ReactNode[] = [];
  const bindings: ReactNode[] = [];
  const genres: ReactNode[] = [];
  const tags = bookResultTags(hit, locale, matchedBookTagIds);
  facts.forEach((fact, index) => {
    if (hit.type === 'schema:Book' && fact.property === 'schema:keywords') return;
    const content = factView(fact, index);
    if (bookLayout && fact.property === 'schema:author') authors.push({ text: fact.text, content });
    else if (bookLayout && fact.property === 'schema:genre') genres.push(content);
    else if (
      hit.type === 'bf:Instance' &&
      (fact.property === 'schema:translator' || fact.property === 'schema:publisher')
    )
      editionCredits.push(content);
    else if (hit.type === 'bf:Instance' && fact.property === 'wdt:P437') bindings.push(content);
    else factItems.push(content);
  });
  const figure = literary && scopeType === hit.type && !ratingOrder ? undefined : hit.figure;
  const bookFooter = genres.length > 0 || tags.length > 0 || lengths.length > 0;
  const compactAsset = asset && !distinguish && !details && !short;
  if (compactAsset) factItems.unshift(<span key="asset">{identity}</span>);
  const pickedAliases = pickResultAliases(hit.aliases, locale);
  const aliasLanguage = pickedAliases?.language;
  const aliases = pickedAliases?.aliases.filter((alias) => alias !== title);
  const reasons = currentReasons(hit.matchEvidence, hit.id);
  // Bind a span to the actual localized source before showing it inline.
  const titleMatch = reasons.find(
    (reason) => reason.field === 'title' && reason.language === label.lang && reason.text === label.text,
  );
  const descriptionMatch = reasons.find(
    (reason) =>
      reason.field === 'description' && reason.language === description.lang && description.text.includes(reason.text),
  );
  const aliasMatches = reasons.filter(
    (reason) => reason.field === 'alias' && reason.language === aliasLanguage && aliases?.includes(reason.text),
  );
  // A translated title can have several printings with the same date and credits.
  const printing =
    repeated &&
    !editionCredits.length &&
    edition?.description === description.text.trim() &&
    description.text.length <= 56;
  const descriptionText = descriptionMatch ? descriptionExcerpt(descriptionMatch, description.text) : description.text;
  const descriptionView = description.text ? (
    <p
      lang={description.lang}
      dir="auto"
      data-slot="search-result-description"
      className={
        printing
          ? 'line-clamp-2 text-start text-sm font-medium text-foreground'
          : 'line-clamp-2 text-start text-sm leading-normal text-muted-foreground sm:text-[15px]'
      }
    >
      {descriptionText}
    </p>
  ) : null;
  const preview = editionCredits.length ? (
    <>
      <p data-slot="edition-credits" className="mb-0.5 text-sm text-foreground">
        <MetaLine items={editionCredits} />
      </p>
      {descriptionView}
    </>
  ) : (
    descriptionView
  );
  const remaining = reasons.filter(
    (reason) => reason !== titleMatch && reason !== descriptionMatch && !aliasMatches.includes(reason),
  );
  const artwork = (
    <Cover
      subject={subject}
      cover={cover}
      emptyVisual={
        hit.type === 'rezics:VideoWork' && hit.summary?.id === hit.id && hit.summary.type === hit.type && !cover ? (
          <VideoListPoster compact subjectId={hit.id} />
        ) : undefined
      }
      src={coverSrc}
      size="fill"
      frameClassName="rounded-sm"
      decorative
      {...(listPresentation ? { listPresentation } : {})}
    />
  );
  const shape = listPresentation?.imageAspect;
  const visual = (
    <FeedCardVisual shape={shape === 'landscape' || shape === 'square' ? shape : 'portrait'}>{artwork}</FeedCardVisual>
  );
  const choose = literary ? m.feed_action_library({}, messageOptions) : undefined;
  const shelf =
    work &&
    librarySignedIn &&
    (literary || hit.type === 'schema:VideoGame' || entry?.state === 'present' || entry?.state === 'absent') ? (
      <WorkLibraryAction
        subjectType={hit.type}
        title={
          shelfTarget
            ? metaText([title, book?.cue, edition?.cue])
            : (choice ?? metaText([title, book?.author, edition?.cue]))
        }
        href={subjectLink}
        locale={locale}
        signedIn={librarySignedIn}
        compact
        entry={entry}
        shelf={{
          choose,
          options: shelfTarget || !choose ? m.search_shelf_options({}, messageOptions) : choose,
          target: shelfTarget,
        }}
      />
    ) : null;
  return (
    <FeedCard
      as={as}
      layout={bookLayout ? 'book' : 'standard'}
      headerAction={shelf}
      title={title}
      titleContent={titleMatch ? highlight(titleMatch) : undefined}
      {...(choice ? { primaryLinkLabel: choice } : {})}
      menu={
        <ResourceMoreActions
          target={{ kind: 'subject', id: hit.id }}
          canonicalHref={canonical}
          contentTitle={choice ?? title}
          shareTitle={title}
        />
      }
      byline={authors.length ? <WorkByline authors={authors} locale={locale} /> : null}
      context={
        distinguish ? (
          <div className="mb-1 text-sm font-medium text-muted-foreground">
            {identity}
            {short && <bdi className={rowType.text || date ? 'ms-2' : undefined}>{short}</bdi>}
          </div>
        ) : null
      }
      {...(label.lang ? { titleLang: label.lang } : {})}
      href={subjectLink}
      forceOverlay={hit.storyOverlay ?? false}
      visual={asset ? <AssetVisual kind={asset.kind}>{cover && visual}</AssetVisual> : visual}
      metadata={
        bindings.length ||
        (!distinguish && (rowType.text || date !== undefined || short)) ||
        details ||
        aliases?.length ||
        factItems.length > 0 ||
        figure ||
        bookFooter ? (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 empty:hidden">
              {bindings.length ? (
                <MetaLine items={[...bindings, (rowType.text || date) && identity]} />
              ) : (
                !distinguish && !compactAsset && identity
              )}
              {!distinguish && short && <bdi>{short}</bdi>}
              {details?.(
                <div className="flex min-w-0 items-center gap-3 border-b pb-3">
                  {cover && <div className="w-16 shrink-0">{artwork}</div>}
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <h3 lang={label.lang} dir="auto" className="text-lg leading-snug font-semibold">
                      {title}
                    </h3>
                    <SubjectMeta
                      className="block text-sm text-muted-foreground"
                      type={typeName}
                      year={dateFact?.date.year}
                      date={dateFact?.date}
                      dateLabel={dateLabel}
                      locale={locale}
                    />
                    {description.text && (
                      <p lang={description.lang} dir="auto" className="line-clamp-2 text-sm">
                        {description.text}
                      </p>
                    )}
                  </div>
                </div>,
              )}
            </div>
            {factItems.length > 0 ? (
              <p data-slot="member-list-row-facts">
                {bookLayout ? (
                  <span className="flex flex-wrap items-baseline gap-x-3 [&>span]:min-w-0">{factItems}</span>
                ) : (
                  <MetaLine className="flex flex-wrap items-baseline gap-x-1 [&>span]:min-w-0" items={factItems} />
                )}
              </p>
            ) : null}
            {figure ? <PublicRatingFigure figure={figure} locale={locale} /> : null}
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
            {bookFooter && <BookResultFooter genres={genres} lengths={lengths} tags={tags} />}
          </>
        ) : null
      }
      preview={
        preview || inspection || remaining.length > 0 ? (
          <>
            {preview}
            {inspection}
            {remaining.length ? (
              <MatchReasons reasons={remaining} locale={locale} primaryInline={remaining[0] !== reasons[0]} />
            ) : null}
          </>
        ) : null
      }
    />
  );
}

export function ResultList({
  hits,
  peerHits,
  analysis,
  ...presentation
}: ResultPresentation & {
  hits: readonly ResultHit[];
  peerHits?: readonly ResultHit[] | undefined;
  analysis?: boolean;
}) {
  const titles = resultTitles(peerHits ?? hits, presentation);
  const entryFor = useResultShelfEntries(hits, presentation.librarySignedIn);
  return (
    <>
      {analysis && <ResultAnalysis hits={hits} {...presentation} />}
      <FeedRows>
        {hits.map((hit) => (
          <li key={`${hit.type}:${hit.id}`} tabIndex={-1} data-search-hit={hit.id}>
            <ResultRow hit={hit} {...presentation} as="div" titles={titles} entry={entryFor(hit)} />
          </li>
        ))}
      </FeedRows>
    </>
  );
}
