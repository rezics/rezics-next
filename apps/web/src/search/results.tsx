import type { ReactNode } from 'react';
import type { KernelClient } from '@rezics/client';
import {
  Cover,
  fallbackListFactProperties,
  fallbackListPresentation,
  parseListPresentation,
  sharedRatio,
  type CoverRatio,
  type ListPresentation,
} from '@rezics/ui/cover';
import { ContentItem, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { ListRow, ListRowControl } from '@rezics/ui/list-row';
import { MetaLine } from '@rezics/ui/meta-line';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ItemDescription } from '@rezics/ui/shadcn/item';
import { cn } from '@rezics/ui/utils';
import { FeedActionBar } from '../features/feed/action-bar';
import { PublicRatingFigure } from '../features/pages/public-rating-figure';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject, type SubjectSummary } from '../media/summary';
import { listKeyFacts } from '../media/type-presentation';
import { m } from '../paraglide/messages.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { pickResultAliases } from './result-aliases';
import { localizedLabel, SubjectMeta } from './result-meta';
export { hitYear, localizedLabel, SubjectMeta, yearText } from './result-meta';
import { matchEvidenceSchema, type MatchEvidence } from './match-evidence';
import * as v from 'valibot';
import { resultDateFact, resultFactLabel, type ResultFactDefinitions } from './work-context/facts';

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

/** One ratio for suggestion thumbnails; search result covers retain each subject type's own ratio. */
export function listRatio(hits: readonly SubjectHit[]): CoverRatio {
  return sharedRatio(hits.map((hit) => coverSubject(hit.id, '', hit.summary, hit.type)));
}

type ResultPresentation = {
  locale: string;
  hitTypes: Record<string, Record<string, string>>;
  yearProperties: readonly string[];
  factDefinitions?: ResultFactDefinitions | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  bookCard?: boolean | undefined;
  bookContext?: ReactNode;
  personalActions?: ReactNode;
  signedIn?: boolean | undefined;
  /** Optional adapter for an already available release presentation; it performs no reads. */
  listPresentationFor?: (types: readonly string[]) => ListPresentation | undefined;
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

export function MatchEvidenceView({ evidence, locale }: { evidence: MatchEvidence | undefined; locale: string }) {
  if (!evidence || evidence.state === 'absent') return null;
  const options = { locale: locale as never };
  if (evidence.state === 'unsupported')
    return (
      <p data-slot="search-match-status" role="status" className="mt-1 text-sm text-muted-foreground">
        {m.search_match_unsupported({}, options)}
      </p>
    );
  if (evidence.state === 'unavailable')
    return (
      <p data-slot="search-match-status" role="status" className="mt-1 text-sm text-muted-foreground">
        {m.search_match_unavailable({}, options)}
      </p>
    );
  const parsed = v.safeParse(matchEvidenceSchema, evidence);
  if (!parsed.success || parsed.output.state !== 'current')
    return (
      <p data-slot="search-match-status" role="status" className="mt-1 text-sm text-muted-foreground">
        {m.search_match_unavailable({}, options)}
      </p>
    );
  const reasons = parsed.output.reasons;
  const primary = reasons[0];
  if (!primary)
    return (
      <p data-slot="search-match-status" role="status" className="mt-1 text-sm text-muted-foreground">
        {m.search_match_unavailable({}, options)}
      </p>
    );
  const text = (reason: (typeof reasons)[number]) => {
    const pieces = [];
    let offset = 0;
    for (const span of reason.spans) {
      if (offset < span.start) pieces.push(reason.text.slice(offset, span.start));
      pieces.push(
        <mark key={`${span.start}:${span.end}`} className="rounded-sm bg-primary/20 font-medium text-foreground">
          {reason.text.slice(span.start, span.end)}
        </mark>,
      );
      offset = span.end;
    }
    if (offset < reason.text.length) pieces.push(reason.text.slice(offset));
    return pieces;
  };
  const renderReason = (reason: (typeof reasons)[number], index: number) => (
    <span key={`${reason.field}:${reason.language}:${index}`} lang={reason.language} dir="auto">
      <span className="font-medium">{evidenceFieldLabel(reason.field, locale)}:</span> {text(reason)}
    </span>
  );
  return (
    <div data-slot="search-match-evidence" className="mt-1 min-w-0 text-sm text-muted-foreground">
      <p data-slot="search-match-primary">{renderReason(primary, 0)}</p>
      {reasons.length > 1 ? (
        <details className="mt-1">
          <summary className="w-fit cursor-pointer underline underline-offset-4">
            {m.search_match_explanation({}, options)}
          </summary>
          <ul className="list-inside list-disc space-y-1 pb-2">
            {reasons.slice(1).map((reason, index) => (
              <li key={`${reason.field}:${reason.language}:${index}`}>{renderReason(reason, index + 1)}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/** Page-local ContentItem composition: visible title anchor, independent facts and a passive text preview. */
export function ResultRow({
  hit,
  locale,
  hitTypes,
  yearProperties,
  factDefinitions,
  listPresentationFor,
  subjectHrefFor,
  bookCard = false,
  bookContext,
  personalActions,
  signedIn = false,
}: ResultPresentation & { hit: ResultHit }) {
  const label = localizedLabel(hit.labels, locale);
  const title = label.text || m.subject_value_unlabelled({}, { locale: locale as never });
  const subjectLink =
    subjectHrefFor?.({ id: hit.id, label: title }) ?? subjectHref({ id: hit.id, label: title }, locale).href;
  const typeName = localizedLabel(Object.hasOwn(hitTypes, hit.type) ? (hitTypes[hit.type] ?? {}) : {}, locale);
  const description = localizedLabel(hit.descriptions ?? {}, locale);
  const dateFact = resultDateFact(hit.facts, yearProperties);
  const date = dateFact?.date;
  const dateLabel = dateFact && resultFactLabel(dateFact.property, factDefinitions, locale);
  const subject = coverSubject(hit.id, title, hit.summary, hit.type);
  const releasedPresentation =
    parseListPresentation(hit.listPresentation) ?? parseListPresentation(listPresentationFor?.(subject.types));
  const listPresentation = releasedPresentation ?? fallbackListPresentation(subject.types);
  const factProperties = releasedPresentation?.keyFacts ?? fallbackListFactProperties(subject.types);
  // Keep each native item target attached while reusing the shared formatter and its four-value cap.
  const facts = (factProperties ?? Object.keys(hit.facts ?? {}))
    .slice(0, 4)
    .flatMap((property) =>
      (hit.facts?.[property] ?? []).slice(0, 3).flatMap((value) =>
        listKeyFacts({ [property]: [value] }, [property], yearProperties, locale).map((formatted) => ({
          ...formatted,
          propertyLabel: resultFactLabel(property, factDefinitions, locale),
          ...(value.kind === 'item' ? { id: value.id } : {}),
        })),
      ),
    )
    .slice(0, 4);
  const badgeProperties = fallbackListFactProperties(subject.types) ?? [];
  const pickedAliases = pickResultAliases(hit.aliases, locale);
  const aliasLanguage = pickedAliases?.language;
  const aliases = pickedAliases?.aliases;
  const metadata =
    typeName.text || date !== undefined || aliases?.length || facts.length > 0 ? (
      <div className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
        <SubjectMeta type={typeName} year={date?.year} date={date} dateLabel={dateLabel} locale={locale} />
        {aliases?.length ? (
          <p data-slot="search-result-aliases" lang={aliasLanguage} dir="auto" className="line-clamp-2">
            {aliases.join(' · ')}
          </p>
        ) : null}
        {facts.length > 0 ? (
          <p data-slot="member-list-row-facts">
            <MetaLine
              items={facts.map((fact, index) => (
                <span
                  key={index}
                  lang={fact.lang}
                  dir="auto"
                  data-property={fact.property}
                  className={
                    badgeProperties.includes(fact.property)
                      ? 'rounded-sm bg-muted px-1.5 py-0.5 text-xs tabular-nums'
                      : undefined
                  }
                >
                  {facts.findIndex((value) => value.property === fact.property) === index && fact.propertyLabel.text ? (
                    <span lang={fact.propertyLabel.lang}>{fact.propertyLabel.text}: </span>
                  ) : null}
                  {fact.id ? (
                    <a
                      className={cn(
                        buttonVariants({ variant: 'link' }),
                        'h-auto min-h-7 max-w-full justify-start whitespace-normal text-start underline',
                      )}
                      href={
                        subjectHrefFor?.({ id: fact.id, label: fact.text }) ??
                        subjectHref({ id: fact.id, label: fact.text }, locale).href
                      }
                    >
                      {fact.text}
                    </a>
                  ) : (
                    fact.text
                  )}
                </span>
              ))}
            />
          </p>
        ) : null}
      </div>
    ) : null;
  const preview = description.text ? (
    <ItemDescription lang={description.lang} dir="auto" className="text-start leading-relaxed">
      {description.text}
    </ItemDescription>
  ) : null;
  if (bookCard) {
    const canonical = subjectHref({ id: hit.id, label: title }, locale).href;
    return (
      <FeedActionBar
        href={subjectLink}
        title={title}
        locale={locale}
        signedIn={signedIn}
        publicShareHref={canonical}
        navigationOnly
        showReadingActions
        subjectTarget
        library={personalActions ? undefined : { href: `${canonical}?slot=collections` }}
        renderCard={(menu, actions) => (
          <ContentItem
            data-book-result={hit.id}
            title={title}
            {...(label.lang ? { titleLang: label.lang } : {})}
            href={subjectLink}
            railPlacement="footer"
            className="py-4 sm:py-5"
            forceOverlay={hit.storyOverlay ?? false}
            visual={
              <div className="w-[88px] sm:w-32">
                <Cover
                  subject={subject}
                  cover={coverOf(hit.summary)}
                  src={coverSrc}
                  ratio="2:3"
                  size="fill"
                  decorative
                />
              </div>
            }
            metadata={
              <>
                {metadata}
                {hit.figure ? <PublicRatingFigure figure={hit.figure} locale={locale} /> : null}
                <MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />
                {bookContext}
              </>
            }
            preview={preview}
            menu={menu}
            actions={actions}
          />
        )}
      >
        {personalActions}
      </FeedActionBar>
    );
  }
  return (
    <ListRow forceOverlay={hit.storyOverlay ?? false} className="flex min-w-0 items-start gap-3 py-3 sm:gap-4 sm:py-4">
      <div data-content-item-slot="visual" className="shrink-0 [&_button]:relative [&_button]:z-10">
        <div
          data-slot="member-list-row-cover"
          className={listPresentation?.imageAspect === 'landscape' ? 'w-32 sm:w-48' : 'w-[72px] sm:w-24'}
        >
          <Cover
            subject={subject}
            cover={coverOf(hit.summary)}
            src={coverSrc}
            size="fill"
            decorative
            {...(listPresentation ? { listPresentation } : {})}
          />
        </div>
      </div>
      <div
        data-slot="item-content"
        className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-4"
      >
        <div className="min-w-0 wrap-anywhere">
          <ContentItemHeading
            lang={label.lang}
            dir="auto"
            data-slot="member-list-row-title"
            className="text-[17px] leading-snug font-semibold sm:text-lg md:text-xl"
          >
            <ContentItemTitleLink
              href={subjectLink}
              lang={label.lang}
              data-slot="list-row-link"
              className="block after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
            >
              <span className="line-clamp-2 sm:line-clamp-1">{title}</span>
            </ContentItemTitleLink>
          </ContentItemHeading>
          <MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />
          {metadata ? (
            <ListRowControl data-content-item-slot="metadata" className="mt-2">
              {metadata}
            </ListRowControl>
          ) : null}
          {preview ? (
            <div data-content-item-slot="preview" className="mt-2">
              {preview}
            </div>
          ) : null}
        </div>
        {hit.figure ? (
          <ListRowControl
            data-content-item-slot="trailing"
            className="mt-3 min-w-0 max-w-48 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:text-right"
          >
            <PublicRatingFigure figure={hit.figure} locale={locale} />
          </ListRowControl>
        ) : null}
      </div>
    </ListRow>
  );
}

export function ResultList({ hits, ...presentation }: ResultPresentation & { hits: readonly ResultHit[] }) {
  return (
    <ul role="list" className={presentation.bookCard ? 'divide-y divide-border/60' : 'space-y-2'}>
      {hits.map((hit) => (
        <ResultRow key={`${hit.type}:${hit.id}`} hit={hit} {...presentation} />
      ))}
    </ul>
  );
}
