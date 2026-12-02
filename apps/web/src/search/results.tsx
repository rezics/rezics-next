import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { KernelClient } from '@rezics/client';
import type { CalendarDate } from '@rezics/filter';
import { pickText } from '@rezics/composition';
import {
  Cover,
  fallbackListFactProperties,
  fallbackListPresentation,
  parseListPresentation,
  sharedRatio,
  type CoverRatio,
  type ListPresentation,
} from '@rezics/ui/cover';
import { SearchResultRow } from '@rezics/ui/search-result';
import { MetaLine } from '@rezics/ui/meta-line';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ItemDescription } from '@rezics/ui/shadcn/item';
import { cn } from '@rezics/ui/utils';
import { PublicRatingFigure } from '../features/pages/public-rating-figure';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject, type SubjectSummary } from '../media/summary';
import { listKeyFacts } from '../media/type-presentation';
import { m } from '../paraglide/messages.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { pickResultAliases } from './result-aliases';
import { hitCalendarDate, releaseDateText } from './release-search-date';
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

type ResultPresentation = {
  locale: string;
  hitTypes: Record<string, Record<string, string>>;
  yearProperties: readonly string[];
  factDefinitions?: ResultFactDefinitions | undefined;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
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
    <span key={`${reason.field}:${reason.language}:${index}`}>
      <span className="font-medium" lang={locale}>
        {evidenceFieldLabel(reason.field, locale)}:
      </span>{' '}
      <span lang={reason.language} dir="auto">
        {text(reason)}
      </span>
    </span>
  );
  return (
    <div data-slot="search-match-evidence" className="mt-1 min-w-0 text-sm text-muted-foreground">
      <p data-slot="search-match-primary">{renderReason(primary, 0)}</p>
      {reasons.length > 1 ? (
        <details className="mt-1">
          <NativeDisclosureSummary className="w-fit cursor-pointer underline underline-offset-4">
            {m.search_match_explanation({}, options)}
          </NativeDisclosureSummary>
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

/** Supplies localized subject data and destinations to the shared Search result layout. */
export function ResultRow({
  as = 'li',
  hit,
  locale,
  hitTypes,
  yearProperties,
  factDefinitions,
  listPresentationFor,
  subjectHrefFor,
}: ResultPresentation & { hit: ResultHit; as?: 'li' | 'div' }) {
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
  return (
    <SearchResultRow
      as={as}
      title={title}
      titleLang={label.lang}
      href={subjectLink}
      forceOverlay={hit.storyOverlay ?? false}
      visual={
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
      }
      matchEvidence={<MatchEvidenceView evidence={hit.matchEvidence} locale={locale} />}
      metadata={
        typeName.text || date !== undefined || aliases?.length || facts.length > 0 ? (
          <>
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
                      {facts.findIndex((value) => value.property === fact.property) === index &&
                      fact.propertyLabel.text ? (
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
          </>
        ) : null
      }
      preview={
        description.text ? (
          <ItemDescription lang={description.lang} dir="auto" className="text-start">
            {description.text}
          </ItemDescription>
        ) : null
      }
      trailing={hit.figure ? <PublicRatingFigure figure={hit.figure} locale={locale} /> : null}
    />
  );
}

export function ResultList({ hits, ...presentation }: ResultPresentation & { hits: readonly ResultHit[] }) {
  return (
    <ul role="list" className="space-y-2">
      {hits.map((hit) => (
        <ResultRow key={`${hit.type}:${hit.id}`} hit={hit} {...presentation} />
      ))}
    </ul>
  );
}
