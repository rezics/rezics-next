import { characterChaptersHref } from '../catalogue/character-work-visit/chapter-link';
import { characterTrailCopy } from '../../books/reader/character-trail-copy';
import type { Locale } from '../../paraglide/runtime.js';
import { relatedBookVisit, useRelatedBookOpen } from '../catalogue/literary-reader/overview';
import { placedReviewsHref } from './subject-community-navigation';
import { relationTargetHref } from './edition-work';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChevronRight } from 'lucide-react';
import { sourceFact } from '../catalogue/source-fields';
import { SubjectNotes } from '../catalogue/subject-notes';
import { SubjectBibliography, bibliographyIndex } from '../catalogue/subject-bibliography';
import { SubjectResourceLinks } from '../catalogue/subject-resource-links';
import { SynopsisFootnoteOutlet } from './synopsis-footnotes';
import { SynopsisSources, SynopsisSourcesProvider, useSynopsisSources } from './synopsis-sources';
import { ReadingDomainContext, SubjectDetailContext } from './reading-overview';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import type { MemberPageTarget } from './member-list-query';
import type { DocumentSnapshot } from '@rezics/document';
import { documentExcerpt } from './document-excerpt';
import { PAGE_GLOBAL_CONTEXT, relatedWorkProperties, type SelectedContext } from '@rezics/composition';
import { useGallerySource } from '../catalogue/subject-artwork/preview-source';
import { OverviewContext, viewHref } from './overview-context';
import { isAssetShelf } from '../../library/asset-shelf';
import { WorkRatingSourcesProvider } from './work-rating-sources';
import { WorkRatings } from './work-ratings';
import { ScreenReadingBinding } from './screen-reading-binding';
import type { ScreenReadingPort } from '../catalogue/screen-reading-port';
import { RatingControlContext, RatingsSection } from './subject-ratings-view';
import { SubjectRatingContext } from './book-ratings-authoring';
import { SubjectCommunityRegion, useSubjectCommunity } from './subject-community-view';
import { composedCommunityRegion } from './subject-community';
import type { PageRead } from '@rezics/composition';
import { CoverCreditLine, type CoverRatio } from '@rezics/ui/cover';
import { SubjectPageCover } from './subject-page-cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSource, coverSubject, type SubjectSummary } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import { originalLanguage } from '../../subject/language';
import {
  copyWorkDisclosureControl,
  RELATION_GROUPS,
  type RelationDefinition,
  type RelationGroup,
} from '../../subject/relations';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import type { Reader } from '../../subject/reader';
import type { Related, Subject, Summary as SubjectCover } from '../../subject/types';
import { subjectViewHref } from '../../subject/subject-href';
import type { AccountProfile } from './account-profile-reading';
import { CreditList } from './credit-directory';
import { CoverCarousel } from '@rezics/ui/cover-carousel';
import { CoverList, ItemCard } from './cover-list';
import { CharacterPreviewRows } from './work-character-preview';
import { characterProperty, characterTarget } from './character-directory/model';
import { spoilerLevel as appearanceSpoilerLevel } from './character-directory/profile';
import { creditAssertion, creditVisit, type CreditAssertion } from '../catalogue/credit-inspection/model';
import { listView, profileWorkStream, readerViewLabel } from './views';
import { subjectStreamHref } from './subject-streams';
import { RelationStream } from './relation-stream';
import { qualifiedNotes, type QualifiedNote } from '../../subject/qualified-relations';
import { relationPreviewCount } from './subject-relations-preview';
import { relationItemRows } from './relation-item-identity';
import { holderItems } from './overview-holder-items';
import { isCastProperty } from '../../subject/cast';
import { workCastAdmitted } from '../catalogue/work-cast/model';
import { WorkCastWindow } from '../catalogue/work-cast/view';
import { collectionListValue } from './collection-list-value';
import {
  bestRank,
  fieldLabel,
  isRecord,
  linkClass,
  linkColor,
  pageText,
  spoilerLevel,
  webUrl,
  type PageLink,
  type Snak,
  type OverviewSources as Sources,
  type Stmt,
} from './shared';
import { statementDocument } from './documents';
import { readPublicSubjectDocument } from './subject-queries';
import { DocumentValue } from './document-value';
import { SpoilerBlur, type ValueLabels } from './values';
import { DescriptionPassage, SubjectPassage } from './subject-passage';
import {
  createSubjectTextRetryController,
  SubjectReadingState,
  type SubjectTextRetryToken,
} from '../../subject/reading-state';
import { countFromLinks, hasMore, sumCounts, type Count } from '../count';
import { useSession } from '../../session/query';
import { subjectHref } from '../../subject/subject-href';
import { synopsisVisitHref } from './subject-summary-reading/visit';
import { summaryReadingFragment, summaryReadingReturn, withSubjectVisitReturn } from './subject-visit-navigation';
import {
  selectedSummary,
  synopsisChoices,
  synopsisReturnMatches,
  type SynopsisChoice,
} from './subject-summary-reading/model';
import { SUMMARY_PROPERTY } from './subject-summary-reading/contract';
export type { Count } from '../count';

/** What one node's read returned: its planned descriptor and body, or the fact that it did not succeed. */
export type Section =
  | {
      ok: false;
      status?: number | undefined;
      code?: string | undefined;
      retryAfter?: string | undefined;
      retryAt?: number | undefined;
    }
  | { ok: true; read: PageRead; body: Record<string, unknown>; sources?: Sources };

/** The page representation a continuation must retain while extending one native stream. */
export type PageRepresentation = {
  context: string;
  population: 'global' | 'realm';
  populationId?: string;
};

export function pageRepresentation(context?: SelectedContext): PageRepresentation {
  if (context?.population.kind === 'realm')
    return { context: context.id, population: 'realm', populationId: context.population.id };
  return { context: context?.id ?? PAGE_GLOBAL_CONTEXT, population: 'global' };
}

export type OverviewValue = {
  locale: string;
  readingView?: string;
  /** The first ReviewList, or the one requested for continuation. */
  reviewNode?: string | undefined;
  readerPreferencesPending?: boolean | undefined;
  hasSynopsis?: boolean;
  reviewsHref?: string | undefined;
  charactersHref?: string | undefined;
  contentLanguage?: string;
  /** The actual routed address, retained for Subject region returns. */
  currentHref?: string;
  pageTarget?: MemberPageTarget | undefined;
  context?: SelectedContext;
  realm?: string | undefined;
  cacheReader?: string | null | undefined;
  subject: string | null;
  subjectType?: string;
  subjectLabel?: string;
  /** The account an agent page is for, and the address of its overview. */
  account?: { id: string; handle: string };
  agentBase?: string;
  /** The account's public profile, when the page's account read succeeded. */
  profile?: AccountProfile;
  operator?: { id: string; handle: string | null; displayName: string | null };
  link: PageLink;
  reader: Reader;
  labels: ValueLabels;
  /** The frame a Zone's appearance fixes for every row. */
  ratio?: CoverRatio;
  /** The frame the page subject's type declares, for its own cover. */
  frameRatio?: CoverRatio;
  unlabelled: string;
  spoilerShow: string;
  details: string;
  cover: string;
  coverVia: string;
  licence: string;
  source: string;
  sources: string;
  sections: Map<string, Section>;
  /** Bounded caller advice from this Subject page response. */
  viewer?: {
    state: 'anonymous' | 'account';
    account?: string;
    context: string;
    actions: { statementPropose: 'allowed' | 'denied' | 'unavailable' };
  };
  releaseDigest?: string;
  /** The existing safe candidate value renderer, bound to this page's related projection. */
  renderCandidateValue?: (snak: Snak & { id?: string }, candidateSubject: string, link?: PageLink) => ReactNode;
  candidatePropertyLabel?: (propertyId: string) => string;
  /**
   * What About holds after the summary, when the page places a `Summary`: the key facts of its first `Statements`
   * node, which then renders nothing itself, and the subject's tags.
   */
  about?: { statements: string; facts: ReactNode; tags: ReactNode; bookDetails?: boolean };
  /** How each relation property reads on this page, from the definition release; absent properties have no label. */
  relations: Record<string, RelationDefinition>;
  /** Native admission for this page's exact released relation directions. */
  relationDirections?: ReleasedRelationDirectionResult[];
  /** Every `RelationGroups` node of the page in document order; the first one renders all of them by group. */
  relationNodes: { id: string; props: Record<string, unknown> }[];
  /** Zone lists continue on the Zone reader; Search TypeList keeps `{ route }` targets. */
  listHref?: (node: string, cursor?: string) => string | undefined;
  /** Zone member rows keep the localized Zone Subject URL. */
  memberHref?: (subject: { id: string; label: string }) => string;
};

export { OverviewContext, viewHref };

/** Page composition installs Screen reading capabilities beside the ordinary overview value. */
export function OverviewRoot({
  value,
  PageValue,
  children,
}: {
  value: OverviewValue;
  PageValue: ScreenReadingPort['PageValue'];
  children: ReactNode;
}) {
  return (
    <ScreenReadingBinding PageValue={PageValue}>
      <OverviewContext.Provider value={value}>
        <SynopsisSourcesProvider>{children}</SynopsisSourcesProvider>
      </OverviewContext.Provider>
    </ScreenReadingBinding>
  );
}

import { OverviewTitle, OverviewSection, OverviewSectionCount, useOverview, Preview, Failed } from './overview-section';
import { selectedRelationEvidence, type RelationEvidenceSlot } from './relation-evidence';
export { headingClass, sectionClass, useOverview, Preview, Failed } from './overview-section';
const anchorClass = 'scroll-mt-32';

/** What a row of related subjects needs from its page; the full relations view supplies the same fields. */
export type RowValue = Pick<
  OverviewValue,
  'locale' | 'link' | 'reader' | 'labels' | 'unlabelled' | 'spoilerShow' | 'ratio' | 'context'
>;

type SubjectRead = { subject: Subject; related: Related; documents?: unknown; summary?: SubjectCover | null };
export type Item = {
  id: string;
  label: ReturnType<typeof pageText>;
  /** When set, list cards keep this destination instead of the global subject URL. */
  href?: string;
  summary?: SubjectSummary;
  type?: string;
  /** Qualifier text such as a role or the credited name. */
  notes: string[];
  qualified?: QualifiedNote[];
  statement?: string | undefined;
  /** Original disclosed assertion; the optional slot is identity, never correction authority. */
  credit?: CreditAssertion | undefined;
  evidenceSlot?: RelationEvidenceSlot;
  gated: boolean;
  /** The property a relation read found the item by, and the holder's date when the read carries one. */
  property?: string;
  date?: string;
  /** Private Home controls are an in-memory projection and never part of a public relation identity. */
  supportSlot?: ReactNode;
};
function subjectRead(section: Section | undefined): SubjectRead | undefined {
  if (!section?.ok || section.read.kind !== 'subject') return;
  const { body } = section;
  return isRecord(body.subject) && body.subject.id === section.read.id && isRecord(body.related)
    ? (body as unknown as SubjectRead)
    : undefined;
}

/** A native continuation belongs to exactly one configured node/property stream. */
function StreamLink({
  value,
  view,
  node,
  cursor,
  title,
}: {
  value: OverviewValue;
  view: string;
  node: string;
  cursor?: string;
  title?: string;
}) {
  const base = viewHref(value, view);
  if (!base) return null;
  const query = new URLSearchParams({ node, ...(cursor ? { cursor } : {}) });
  return (
    <a
      data-slot={cursor ? 'continue-stream' : 'restart-stream'}
      className={linkClass}
      href={`${base}${base.includes('?') ? '&' : '?'}${query}`}
    >
      {cursor
        ? m.subject_section_more(
            {
              label:
                title ||
                readerViewLabel(view, value.locale) ||
                m.subject_relations({}, { locale: value.locale as never }),
            },
            { locale: value.locale as never },
          )
        : m.subject_relation_restart({}, { locale: value.locale as never })}
    </a>
  );
}

/** A date in the kernel's partial ISO form, shown at its own precision; any other form is left out. */
export function dateText(value: unknown, locale: string): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(-?\d{4,})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) return null;
  const date = new Date(0);
  date.setUTCFullYear(Number(match[1]), Number(match[2] ?? 1) - 1, Number(match[3] ?? 1));
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    year: 'numeric',
    ...(match[2] ? { month: 'long' } : {}),
    ...(match[3] ? { day: 'numeric' } : {}),
  }).format(date);
}

/** The year of a date in the kernel's partial ISO form: the one secondary line a card has room for. */
export function yearText(value: unknown, locale: string): string | null {
  const year = typeof value === 'string' ? /^-?\d{4,}/.exec(value)?.[0] : undefined;
  return year === undefined ? null : dateText(year, locale);
}

/** The holders of a read with their year as the secondary line, when the read carries a date. */
function datedItems(items: Item[], locale: string): Item[] {
  return items.map((item) => {
    const year = yearText(item.date, locale);
    return year ? { ...item, notes: [...item.notes, year] } : item;
  });
}

function limitOf(props: Record<string, unknown>): number {
  return typeof props.limit === 'number' && props.limit >= 1 ? Math.min(props.limit, 12) : 12;
}

/** The holders a `links` read returned, in the kernel's order. */
function linkItems(
  section: Section | undefined,
  limit: number,
  value?: OverviewValue,
): { items: Item[]; count?: Count; more: boolean } | undefined {
  if (!section?.ok || section.read.kind !== 'links') return;
  return holderItems(section.body, limit, value?.locale, value?.reader.spoilerLevel);
}

export { holderItems } from './overview-holder-items';

/** The statements the page subject holds for one property, shown as items with their qualifiers. */
export function statementItems(
  section: Section | undefined,
  property: unknown,
  limit: number,
  value: OverviewValue,
): { items: Item[]; count: Count | undefined; more?: boolean } | undefined {
  if (section?.ok && section.read.kind === 'relations') {
    const appearances = property === characterProperty;
    if (appearances && section.read.property !== property) return;
    const rows = relationItemRows(section.body.relations, 'relations');
    if (!rows || (appearances && rows.length > section.read.limit)) return;
    const items = rows.slice(0, limit).flatMap((row): Item[] => {
      if (typeof row.target !== 'string' || !isRecord(row.statement) || !isRecord(row.summary)) return [];
      if (appearances && !characterTarget(row)) return [];
      const statement = row.statement;
      const level = (appearances ? appearanceSpoilerLevel : spoilerLevel)(statement as unknown as Stmt);
      if (level > 2) return [];
      const evidenceProperty = typeof property === 'string' ? property : undefined;
      const evidenceSlot = selectedRelationEvidence(
        evidenceProperty,
        row.target,
        evidenceProperty === undefined ? undefined : value.relations[evidenceProperty]?.slotKey,
        statement,
      );
      const originalCredit =
        value.subject && isCastProperty(property)
          ? creditAssertion({
              subject: value.subject,
              property,
              statement: statement.id,
              assertion: statement,
              related: row.related,
            })
          : undefined;

      return [
        {
          id: row.target,
          label: { text: typeof row.label === 'string' ? row.label : '', lang: undefined },
          ...(typeof row.type === 'string' ? { type: row.type } : {}),
          ...(typeof row.date === 'string' ? { date: row.date } : {}),
          statement: typeof statement.id === 'string' ? statement.id : undefined,
          ...(isRecord(row.summary) ? { summary: row.summary as unknown as SubjectSummary } : {}),
          notes: [],
          ...(originalCredit ? { credit: originalCredit } : {}),
          ...(evidenceSlot ? { evidenceSlot } : {}),
          qualified: qualifiedNotes(statement as unknown as Stmt, row.related, value.locale),
          gated: level > value.reader.spoilerLevel,
        },
      ];
    });
    const count =
      isRecord(section.body.count) && typeof section.body.count.value === 'number'
        ? countFromLinks({ value: section.body.count.value, exact: section.body.count.exact === true }, items.length)
        : undefined;
    return {
      items,
      count,
      more: hasMore(count, items.length) || typeof section.body.next === 'string' || rows.length > limit,
    };
  }
  const read = subjectRead(section);
  if (!read || typeof property !== 'string') return;
  const held = Object.hasOwn(read.subject.statements, property) ? read.subject.statements[property] : undefined;
  const candidates = (held ?? []) as unknown as Stmt[];
  const statements = (read.subject.relationCounts ? candidates : bestRank(candidates)).filter(
    (statement) =>
      statement.rank !== 'deprecated' &&
      statement.value.type === 'value' &&
      statement.property.data_type === 'wikibase-item' &&
      typeof statement.value.content === 'string',
  );
  const qualifierRelated = Object.fromEntries(
    Object.entries(read.related).map(([id, related]) => {
      const label = pageText(related.labels, value.locale);
      return [
        id,
        {
          id: related.redirect ?? id,
          ...(related.type ? { type: related.type } : {}),
          ...(related.types ? { types: related.types } : {}),
          label: { value: label.text, language: label.lang ?? value.locale },
          ...(related.cover !== undefined ? { cover: related.cover } : {}),
        },
      ];
    }),
  );
  const items = statements.slice(0, limit).flatMap((statement): Item[] => {
    const target = statement.value.content as string;
    const entry = Object.hasOwn(read.related, target) ? read.related[target] : undefined;
    if (!entry) return [];
    return [
      {
        id: entry.redirect ?? target,
        label: pageText(entry.labels, value.locale),
        statement: statement.id,
        ...(entry.type ? { type: entry.type } : {}),
        ...(entry.type
          ? {
              summary: {
                id: entry.redirect ?? target,
                type: entry.type,
                ...(entry.types ? { types: entry.types } : {}),
                label: { value: pageText(entry.labels, value.locale).text, language: value.locale },
                ...(entry.cover ? { cover: entry.cover } : {}),
              },
            }
          : {}),
        notes: [],
        ...(isCastProperty(property) && value.subject
          ? {
              credit: creditAssertion({
                subject: value.subject,
                property,
                statement: statement.id,
                assertion: statement,
                related: qualifierRelated,
              }),
            }
          : {}),
        qualified: qualifiedNotes(statement, qualifierRelated, value.locale),
        gated: spoilerLevel(statement) > value.reader.spoilerLevel,
      },
    ];
  });
  const count = relationPreviewCount(read.subject as unknown as Record<string, unknown>, property);
  return { items, count, more: count ? hasMore(count, items.length) : statements.length > 0 };
}

function LinkSection(
  props: Record<string, unknown>,
  slot: string,
  title: string,
  view: string,
  forward: boolean,
  propertyView?: string,
) {
  const literary = useContext(ReadingDomainContext) === 'book';
  const state = useOverview(props.id);
  if (!state?.value.subject) return null;
  const { value, section } = state;
  const id = String(props.id);
  const definition = typeof props.property === 'string' ? value.relations[props.property] : undefined;
  const workCharactersHref =
    forward &&
    view === 'characters' &&
    props.property === characterProperty &&
    !props.paged &&
    !value.account &&
    value.readingView === 'overview'
      ? value.charactersHref
      : undefined;
  // A routed reader destination has a familiar name; property labels still qualify its rows.
  title =
    (workCharactersHref && title) ||
    (forward ? definition?.forwardReaderLabel : definition?.readerLabel) ||
    title ||
    fieldLabel({ text: (forward ? definition?.forwardLabel : definition?.label) || '' }, value.locale).text ||
    readerViewLabel(view, value.locale) ||
    value.unlabelled;
  const text = pageText(props.title, value.locale);
  if (!forward && value.relationDirections !== undefined && typeof props.property === 'string') {
    const admission = value.relationDirections.find(
      (entry) => entry.property === props.property && entry.direction === 'inverse',
    );
    // Shared templates can include a stream that has no meaning for this released type.
    if (admission?.state === 'unsupported' && admission.reason === 'inapplicable-type') return null;
    if (admission?.state !== 'admitted')
      return <Failed slot={slot} id={id} title={text.text || title} titleLang={text.lang} locale={value.locale} />;
  }
  if (props.paged === true)
    return (
      <RelationStream
        value={value}
        section={section ?? { ok: false }}
        node={id}
        view={view}
        title={text.text || title}
        titleLang={text.lang}
        workCast={forward && view === 'credits' && isCastProperty(props.property)}
      />
    );
  if (!section?.ok)
    return (
      <>
        <Failed slot={slot} id={id} title={text.text || title} titleLang={text.lang} locale={value.locale} />
        {props.paged === true && <StreamLink value={value} view={view} node={id} />}
      </>
    );
  const limit = workCharactersHref ? Math.min(6, limitOf(props)) : limitOf(props);
  const found = forward ? statementItems(section, props.property, limit, value) : linkItems(section, limit, value);
  if (!found)
    return <Failed slot={slot} id={id} title={text.text || title} titleLang={text.lang} locale={value.locale} />;
  if (found.items.length === 0 && !found.more && !found.count?.value && props.paged !== true) {
    if (forward && props.property === 'schema:exampleOfWork') {
      return (
        <Preview
          slot={slot}
          id={id}
          title={text.text || title}
          titleLang={text.text ? text.lang : undefined}
          count={found.count}
          more={false}
          href={viewHref(value, view, propertyView)}
          locale={value.locale}
        >
          <p role="status">{m.subject_relation_empty_page({}, { locale: value.locale as never })}</p>
        </Preview>
      );
    }
    return null;
  }
  if (
    forward &&
    props.property === 'schema:exampleOfWork' &&
    copyWorkDisclosureControl({ items: found.items, count: found.count }) === 'withheld'
  ) {
    return (
      <Preview
        slot={slot}
        id={id}
        title={text.text || title}
        titleLang={text.text ? text.lang : undefined}
        count={found.count}
        more={false}
        href={viewHref(value, view, propertyView)}
        locale={value.locale}
      >
        <p role="status">{m.library_copy_reading_context_withheld({}, { locale: value.locale as never })}</p>
      </Preview>
    );
  }
  // Only a complete, unqualified parent can trade its card for a single bibliographic link.
  const parent = found.items[0];
  if (
    literary &&
    forward &&
    (props.property === 'schema:exampleOfWork' || props.property === 'rezics:sideStoryOf') &&
    found.count?.relation === 'exact' &&
    found.count.value === 1 &&
    found.items.length === 1 &&
    parent?.label.text &&
    !parent.gated &&
    !parent.qualified?.length
  ) {
    const sameTitle = parent.label.text === value.subjectLabel;
    const options = { locale: value.locale as never };
    return (
      <section
        data-slot={slot}
        aria-labelledby={id + '-title'}
        className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-3 gap-y-0.5"
      >
        <h2
          id={id + '-title'}
          className={sameTitle ? 'sr-only' : 'text-sm font-medium text-muted-foreground'}
          lang={text.lang}
        >
          {text.text || title}
        </h2>
        <div data-statement={parent.statement} className="min-w-0 wrap-anywhere">
          <value.link
            className="ui-touch-target font-medium focus-visible:outline-2 focus-visible:outline-ring"
            href={relationTargetHref({ id: parent.id, label: parent.label.text }, value.locale, value.context)}
          >
            {sameTitle ? (
              <>
                <span className="underline underline-offset-4">{m.library_entry_reading_open_work({}, options)}</span>
                <span className="text-sm text-muted-foreground"> · {m.thread_related_same_title({}, options)}</span>
                <bdi className="sr-only" lang={parent.label.lang}>
                  {' '}
                  {parent.label.text}
                </bdi>
              </>
            ) : (
              <bdi className="underline underline-offset-4" lang={parent.label.lang}>
                {parent.label.text}
              </bdi>
            )}
          </value.link>
        </div>
      </section>
    );
  }
  const listed = { ...found, items: datedItems(found.items, value.locale) };
  if (
    value.readingView === 'overview' &&
    value.subjectType === 'wd:Q7725310' &&
    !forward &&
    props.property === 'wdt:P179' &&
    listed.items.length
  ) {
    const o = { locale: value.locale as never };
    const href = viewHref(value, view, propertyView);
    const series = viewHref(value, 'overview');
    const more = listed.more ?? hasMore(listed.count, listed.items.length);
    return (
      <CoverCarousel
        key={value.subject}
        id={id}
        title={text.text || title}
        {...(text.lang ? { titleLang: text.lang } : {})}
        items={listed.items}
        getItemKey={(item) => item.statement ?? item.id}
        renderItem={(item) => (
          <ItemCard item={item} value={value} returnTo={series ? series + '#subject-heading' : undefined} />
        )}
        labels={{
          previous: m.library_subject_continuation_previous({}, o),
          next: m.library_subject_continuation_next({}, o),
          page: (page, pages) => m.thread_inspect_page({ page: String(page), pages: String(pages) }, o),
        }}
        footer={
          more &&
          href && (
            <value.link href={href} className={linkClass}>
              {m.home_see_all({}, o)}
            </value.link>
          )
        }
      />
    );
  }
  const workCast = forward && view === 'credits' && isCastProperty(props.property);
  const castWindowReady =
    workCast &&
    workCastAdmitted(value, props.property) &&
    section?.ok === true &&
    (section.read.kind === 'relations'
      ? section.read.property === props.property
      : section.read.kind === 'subject' &&
        isRecord(section.body.subject) &&
        isRecord(section.body.subject.statements) &&
        typeof props.property === 'string' &&
        Object.hasOwn(section.body.subject.statements, props.property));
  const workStream =
    value.readingView === 'overview' &&
    !value.account &&
    !forward &&
    section.read.kind === 'links' &&
    section.read.property === props.property
      ? profileWorkStream(value.subjectType, section.read.property)
      : undefined;
  const destination = workStream ? 'works' : view;
  const href = workCharactersHref ?? viewHref(value, destination, propertyView);
  const currentCreditVisit = creditVisit(value, workStream ?? id, section, destination);
  const more = props.paged !== true && (listed.more ?? hasMore(listed.count, listed.items.length));
  const character =
    value.readingView === 'overview' && value.subjectType === 'wd:Q95074' && !value.account && view === 'appearances'
      ? viewHref(value, 'overview')
      : null;
  return (
    <Preview
      slot={workCharactersHref ? 'work-character-preview' : slot}
      id={id}
      title={text.text || title}
      titleLang={text.text ? text.lang : undefined}
      count={workCharactersHref && listed.items.some((item) => item.gated) ? undefined : listed.count}
      more={!!workCharactersHref || more}
      href={workStream && href ? subjectStreamHref(href, workStream) : href}
      locale={value.locale}
    >
      {listed.items.length === 0 && (
        <p role="status">{m.subject_relation_empty_page({}, { locale: value.locale as never })}</p>
      )}
      {castWindowReady && listed.items.length > 0 ? (
        <WorkCastWindow
          items={listed.items}
          value={value}
          label={text.text || title}
          creditVisit={currentCreditVisit}
          navigation={{ node: id }}
        />
      ) : slot === 'credits' ? (
        <CreditList
          items={listed.items}
          value={value}
          label={text.text || title}
          contributors={forward && props.property === 'schema:contributor'}
          preview
          creditVisit={currentCreditVisit}
        />
      ) : workCharactersHref ? (
        <div className="@container">
          <CharacterPreviewRows items={listed.items} value={value} />
        </div>
      ) : (
        <CoverList
          items={character && more && href ? listed.items.slice(0, 6) : listed.items}
          returnTo={character ? character + '#subject-heading' : undefined}
          {...(value.subjectType === 'wd:Q95074' && !forward && props.property === 'schema:character'
            ? {
                itemVisit: (item: Item) => {
                  if (
                    item.gated ||
                    !item.statement ||
                    !value.subject ||
                    item.credit?.statement.value.content !== value.subject
                  )
                    return;
                  const work = relationTargetHref({ id: item.id, label: item.label.text }, value.locale, value.context);
                  const chapters = characterChaptersHref(
                    work,
                    item.type ?? item.summary?.type,
                    value.subject,
                    value.realm,
                  );
                  if (!chapters) return;
                  const recap =
                    appearanceSpoilerLevel(item.credit.statement) === 0 &&
                    characterChaptersHref(work, item.type ?? item.summary?.type, value.subject, value.realm, 'recap');
                  const link = (target: string, label: string) => (
                    <value.link
                      href={withSubjectVisitReturn(
                        target,
                        character ? character + '#subject-heading' : (value.currentHref ?? ''),
                        value.locale,
                      )}
                      className="ui-touch-target flex items-center justify-center px-2 text-center text-xs font-medium underline underline-offset-4 wrap-anywhere"
                    >
                      {label}
                    </value.link>
                  );
                  return {
                    details: (
                      <>
                        {link(chapters, m.book_chapter_search_appearances({}, { locale: value.locale as Locale }))}
                        {recap && link(recap, characterTrailCopy[value.locale as Locale].recap)}
                      </>
                    ),
                  };
                },
              }
            : {})}
          value={value}
          label={text.text || title}
          preview={props.paged !== true}
          creditVisit={currentCreditVisit}
          openExactEditions={view === 'editions' && props.property === 'schema:exampleOfWork'}
        />
      )}
      {props.paged === true && section.ok && typeof section.body.next === 'string' && (
        <StreamLink value={value} view={view} node={id} cursor={section.body.next} title={text.text || title} />
      )}
    </Preview>
  );
}

export const GROUP_TITLES: Record<RelationGroup, (options: { locale: never }) => string> = {
  order: (options) => m.subject_relation_group_order({}, options),
  derivation: (options) => m.subject_relation_group_derivation({}, options),
  world: (options) => m.subject_relation_group_world({}, options),
  membership: (options) => m.subject_relation_group_membership({}, options),
  association: (options) => m.subject_relation_group_association({}, options),
  other: (options) => m.subject_relation_group_other({}, options),
};

type RelationEntry = { property: string; label: string; group: RelationGroup; items: Item[]; more: boolean };

/**
 * The relations of the page, grouped by relation group. Each `RelationGroups` node reads one property; the first
 * renders them all so a group gathers its properties wherever the template placed them. Items keep the kernel's
 * order, which follows each property's declared key.
 */
export function RelationGroups(props: Record<string, unknown>) {
  const literary = useContext(ReadingDomainContext) === 'book';
  const state = useOverview(props.id);
  const open = useRelatedBookOpen(state?.value.cacheReader);
  if (!state?.value.subject) return null;
  const { value } = state;
  const nodes = value.relationNodes.length ? value.relationNodes : [{ id: String(props.id), props }];
  if (nodes[0]!.id !== props.id) return null;
  const options = { locale: value.locale as never };
  const title = pageText(props.title, value.locale);
  const customTitle = nodes.length === 1 && title.text;
  const heading = customTitle || m.subject_relations({}, options);
  const headingLanguage = customTitle ? title.lang : undefined;
  const id = String(props.id);
  if (nodes.some((node) => node.props.paged === true))
    return (
      <div className="space-y-8">
        {nodes.map((node) => {
          const section = value.sections.get(node.id);
          const property = String(node.props.property ?? '');
          const text = pageText(node.props.title, value.locale);
          const definition = value.relations[property];
          const forward = section?.ok && section.read.kind === 'relations';
          const title =
            text.text ||
            (forward ? definition?.forwardReaderLabel : definition?.readerLabel) ||
            fieldLabel({ text: (forward ? definition?.forwardLabel : definition?.label) || '' }, value.locale).text ||
            heading;
          return (
            <RelationStream
              key={node.id}
              value={value}
              section={section ?? { ok: false }}
              node={node.id}
              view="relations"
              title={title}
              titleLang={text.lang}
            />
          );
        })}
      </div>
    );

  const entries: RelationEntry[] = [];
  const groupParts = new Map<RelationGroup, (Count | undefined)[]>();
  const totalParts: (Count | undefined)[] = [];
  let failed = 0;
  for (const node of nodes) {
    const section = value.sections.get(node.id);
    const property = typeof node.props.property === 'string' ? node.props.property : '';
    const definition = Object.hasOwn(value.relations, property) ? value.relations[property] : undefined;
    const group = definition?.group ?? 'other';
    const listed = linkItems(
      section,
      node.props.paged === true ? Number.POSITIVE_INFINITY : limitOf(node.props),
      value,
    );
    if (!listed) {
      failed += 1;
      const parts = groupParts.get(group) ?? [];
      parts.push(undefined);
      groupParts.set(group, parts);
      totalParts.push(undefined);
      continue;
    }
    const parts = groupParts.get(group) ?? [];
    parts.push(listed.count);
    groupParts.set(group, parts);
    totalParts.push(listed.count);
    if (listed.items.length > 0)
      entries.push({
        property,
        label: pageText(node.props.title, value.locale).text || definition?.readerLabel || definition?.label || '',
        group,
        items: listed.items,
        more: listed.more,
      });
  }
  if (failed === nodes.length)
    return <Failed slot="relation-groups" id={id} title={heading} titleLang={headingLanguage} locale={value.locale} />;
  if (entries.length === 0 && failed === 0) return null;

  const groups = RELATION_GROUPS.flatMap((group) => {
    const members = entries.filter((entry) => entry.group === group);
    return members.length ? [{ group, members }] : [];
  });
  const total = sumCounts(totalParts);
  const single = entries.length === 1 && entries[0]!.more && !failed;
  const specificTitle = literary && entries.length === 1 && !failed && entries[0]!.label;
  const groupTitle = specificTitle || heading;
  return (
    <OverviewSection
      id={id}
      data-slot="relation-groups"
      onClickCapture={literary ? open : undefined}
      headingId={`${id}-title`}
      title={groupTitle}
      titleLang={headingLanguage}
      href={single ? viewHref(value, 'relations', entries[0]!.property) : null}
      count={<OverviewSectionCount count={total} locale={value.locale} />}
      className={anchorClass}
    >
      {groups.map(({ group, members }) => {
        const items = members.flatMap((entry) =>
          entry.items.map((item): Item => {
            const year = yearText(item.date, value.locale);
            return { ...item, notes: [specificTitle ? '' : entry.label, ...item.notes, year ?? ''].filter(Boolean) };
          }),
        );
        const count = sumCounts(groupParts.get(group) ?? []);
        const discovery =
          literary && members.every((entry) => relatedWorkProperties.some((id) => id === entry.property));
        const groupHref =
          groups.length > 1 && members.length === 1 && members[0]!.more
            ? viewHref(value, 'relations', members[0]!.property)
            : null;
        const more = single || groupHref ? [] : members.filter((entry) => entry.more);
        return (
          <div key={group} data-slot="relation-group" data-group={group} className="min-w-0 space-y-3">
            {(groups.length > 1 || more.length > 0) && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                  {groups.length > 1 && (
                    <h3 className="text-lg font-semibold tracking-tight">
                      <OverviewTitle title={GROUP_TITLES[group](options)} href={groupHref} />
                    </h3>
                  )}
                  {groups.length > 1 && <OverviewSectionCount count={count} locale={value.locale} />}
                </div>
                {more.map((entry) => {
                  const href = viewHref(value, 'relations', entry.property);
                  return (
                    href && (
                      <a
                        key={entry.property}
                        data-slot="see-all"
                        href={href}
                        className={`${linkClass} ${linkColor} text-sm font-medium hover:underline`}
                      >
                        {entry.label
                          ? m.subject_relation_see_all({ label: entry.label }, options)
                          : m.home_see_all({}, options)}
                      </a>
                    )
                  );
                })}
              </div>
            )}
            <CoverList
              items={items}
              value={value}
              label={groups.length > 1 ? GROUP_TITLES[group](options) : groupTitle}
              compactRows={literary && !discovery && items.length <= 3}
              discovery={discovery ? {} : undefined}
              {...(literary && value.subjectType === 'schema:Book'
                ? { itemVisit: (item: Item) => relatedBookVisit(value, item) }
                : {})}
              preview
            />
          </div>
        );
      })}
      {failed > 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.subject_section_failed({}, options)}{' '}
          <a data-slot="retry" href="" className={`${linkClass} ${linkColor} font-medium hover:underline`}>
            {m.subject_section_retry({}, options)}
          </a>
        </p>
      )}
    </OverviewSection>
  );
}

/** A list of the subjects whose statement of one property points at the page subject, in the property's declared order. */
export function SubjectList(props: Record<string, unknown>) {
  const view = listView(props.property);
  return LinkSection(
    props,
    'subject-list',
    '',
    view ?? 'relations',
    false,
    !view && typeof props.property === 'string' ? props.property : undefined,
  );
}

export function Appearances(props: Record<string, unknown>) {
  const locale = useContext(OverviewContext)?.locale ?? 'en';
  return LinkSection(
    props,
    'appearances',
    props.direction === 'forward'
      ? m.subject_characters({}, { locale: locale as never })
      : m.subject_appearances({}, { locale: locale as never }),
    props.direction === 'forward' ? 'characters' : 'appearances',
    props.direction === 'forward',
  );
}

export function Credits(props: Record<string, unknown>) {
  const locale = useContext(OverviewContext)?.locale ?? 'en';
  return LinkSection(
    props,
    'credits',
    props.direction === 'forward'
      ? m.subject_credits({}, { locale: locale as never })
      : m.subject_works({}, { locale: locale as never }),
    props.direction === 'forward' ? 'credits' : 'works',
    props.direction === 'forward',
  );
}

export function CollectionList(props: Record<string, unknown>) {
  const state = useOverview(props.id);
  if (!state?.value.subject) return null;
  const { value, section } = state;
  const id = String(props.id);
  const title = pageText(props.title, value.locale);
  const heading = title.text || m.subject_lists({}, { locale: value.locale as never });
  const page = section?.ok && section.read.kind === 'collections' ? collectionListValue(section.body) : undefined;
  if (!page)
    return <Failed slot="collection-list" id={id} title={heading} titleLang={title.lang} locale={value.locale} />;
  const allCollections = page.collections;
  const collections = props.paged === true ? allCollections : allCollections.slice(0, limitOf(props));
  const count = countFromLinks(page.count, collections.length);
  if (collections.length === 0) {
    if (props.paged !== true) return null;
    const options = { locale: value.locale as never };
    const next = typeof page.next === 'string' ? page.next : undefined;
    return (
      <Preview
        slot="collection-list"
        id={id}
        title={heading}
        titleLang={title.lang}
        count={count}
        more={false}
        href={viewHref(value, 'lists')}
        locale={value.locale}
      >
        <p role="status">{next ? m.public_read_sparse({}, options) : m.public_read_empty({}, options)}</p>
        {next ? <StreamLink value={value} view="lists" node={id} cursor={next} title={heading} /> : null}
      </Preview>
    );
  }
  const more =
    typeof page.next === 'string' || allCollections.length > collections.length || hasMore(count, collections.length);
  const Link = value.link;
  return (
    <Preview
      slot="collection-list"
      id={id}
      title={heading}
      titleLang={title.lang}
      count={count}
      more={props.paged !== true && more}
      href={viewHref(value, 'lists')}
      locale={value.locale}
    >
      <ul className="space-y-2">
        {collections.map((collection) => {
          const curator = collection.curator;
          const name = curator?.displayName ? curator.displayName : curator?.handle ? `@${curator.handle}` : '';
          const options = { locale: value.locale as never };
          const collectionTitle = collection.title || value.unlabelled;
          const multiplicity =
            collection.multiplicity > 1
              ? m.library_subject_multiplicity({ count: collection.multiplicity }, options)
              : null;
          return (
            <li key={collection.id}>
              <ContentItemFrame as="div" className="min-w-0 py-3 sm:py-4">
                <ContentItemHeading
                  level={3}
                  className="min-w-0 text-[17px] leading-snug font-semibold [overflow-wrap:anywhere] sm:text-lg md:text-xl"
                >
                  <ContentItemTitleLink
                    as={Link}
                    className={`block content-center ${linkClass} ${linkColor} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
                    href={`/${encodeURIComponent(value.locale)}/collections/${encodeURIComponent(collection.id)}`}
                  >
                    {collectionTitle}
                  </ContentItemTitleLink>
                </ContentItemHeading>
                {(name !== '' || multiplicity !== null) && (
                  <div
                    data-content-item-slot="metadata"
                    className="mt-2 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere] sm:text-sm"
                  >
                    <MetaLine items={[name ? m.subject_collection_by({ name }, options) : null, multiplicity]} />
                  </div>
                )}
              </ContentItemFrame>
            </li>
          );
        })}
      </ul>
    </Preview>
  );
}

export function Cover(props: Record<string, unknown>) {
  const state = useOverview(props.id);
  if (!state?.section) return null;
  const { value, section } = state;
  const read = subjectRead(section);
  if (!read) return <Failed slot="subject-cover" id={String(props.id)} title={value.cover} locale={value.locale} />;
  const title = pageText(read.subject.labels, value.locale, originalLanguage(read.subject)).text || value.unlabelled;
  const options = { locale: value.locale as never };
  const ratio = value.frameRatio ?? value.ratio;
  return (
    <div data-slot="subject-cover" className="w-60 max-w-full">
      <SubjectPageCover
        subject={coverSubject(read.subject.id, title, read.summary, read.subject.type)}
        cover={coverOf(read.summary)}
        size="lg"
        src={coverSrc}
        suitability={value.reader.suitability}
        labels={value.labels.cover}
        title={title}
        via={value.coverVia}
        openLabel={m.subject_cover_open({ title }, options)}
        closeLabel={m.subject_cover_close({}, options)}
        locale={value.locale}
        {...(ratio ? { ratio } : {})}
      />
    </div>
  );
}

function summaryExcerpt(document: DocumentSnapshot, book: boolean) {
  return book
    ? documentExcerpt(document, 900, { maxParagraphs: 5, paragraphSeparator: '\n', plain: true })
    : documentExcerpt(document);
}

/** Native disclosure keeps the complete document readable without JavaScript. */
function SummaryPassage({
  document,
  language,
  value,
  expanded,
  onExpandedChange,
}: {
  document: DocumentSnapshot;
  language: string;
  value: OverviewValue;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const book = useContext(SubjectDetailContext);
  const excerpt = summaryExcerpt(document, book);
  const body = (
    <DocumentValue
      footerNotes
      document={document}
      lang={language === value.locale ? undefined : language}
      locale={value.locale}
      labels={value.labels}
    />
  );
  return (
    <SubjectPassage
      book={book}
      excerpt={excerpt}
      language={language}
      locale={value.locale}
      {...(expanded === undefined ? {} : { open: expanded })}
      {...(onExpandedChange ? { onOpenChange: onExpandedChange } : {})}
    >
      {body}
    </SubjectPassage>
  );
}

type SummaryRetryTarget = {
  subjectId: string;
  statementId: string;
  documentId: string;
  digest: string;
  language: string;
  locale: string;
};
type SummaryRetryController = {
  select(target: SummaryRetryTarget | null): void;
  begin(target: SummaryRetryTarget): SubjectTextRetryToken<SummaryRetryTarget> | null;
  isCurrent(token: SubjectTextRetryToken<SummaryRetryTarget>): boolean;
  finish(token: SubjectTextRetryToken<SummaryRetryTarget>): void;
  retire(target?: SummaryRetryTarget): void;
};
type SummaryRetryState = {
  target: SummaryRetryTarget;
  attempt: SubjectTextRetryToken<SummaryRetryTarget>;
  status: 'pending' | 'failed' | 'read';
};

function summaryRetryReference(
  candidate: Pick<SynopsisChoice, 'statement' | 'language'> | undefined,
): Omit<SummaryRetryTarget, 'subjectId' | 'locale'> | undefined {
  const statement = candidate?.statement;
  const content = statement?.value.type === 'value' ? statement.value.content : undefined;
  if (
    !statement ||
    typeof statement.id !== 'string' ||
    !isRecord(content) ||
    typeof content.document !== 'string' ||
    typeof content.digest !== 'string' ||
    typeof content.language !== 'string'
  )
    return;
  return {
    statementId: statement.id,
    documentId: content.document,
    digest: content.digest,
    language: content.language,
  };
}

function summaryDocumentMatches(document: unknown, target: SummaryRetryTarget): boolean {
  return (
    isRecord(document) &&
    document.id === target.documentId &&
    document.subjectId === target.subjectId &&
    document.candidateId === target.statementId &&
    document.digest === target.digest &&
    document.language === target.language &&
    document.availability === 'available'
  );
}

function synopsisLanguageName(language: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(language) || language;
  } catch {
    return language;
  }
}

// Admission has already selected one rank for all choices. Only language and occurrence distinguish them.
function synopsisOptions(choices: readonly SynopsisChoice[], locale: string) {
  if (choices.length < 2) return [];
  const groups = new Map<string, SynopsisChoice[]>();
  for (const choice of choices) {
    const held = groups.get(choice.language);
    if (held) held.push(choice);
    else groups.set(choice.language, [choice]);
  }
  const items: { value: string; label: string }[] = [];
  for (const [language, group] of groups) {
    const name = groups.size > 1 ? synopsisLanguageName(language, locale) : '';
    group.forEach((choice, index) => {
      const number =
        group.length > 1 ? m.subject_synopsis_candidate({ number: index + 1 }, { locale: locale as never }) : '';
      items.push({ value: choice.statement.id, label: [name, number].filter(Boolean).join(' · ') });
    });
  }
  return items;
}

function subjectRevision(subject: Subject): string | undefined {
  const revision: unknown = (subject as { revision?: unknown }).revision;
  return typeof revision === 'number'
    ? String(revision)
    : typeof revision === 'string' && revision.length <= 128
      ? revision
      : undefined;
}

function SummaryContent({
  id,
  value,
  section,
  read,
}: {
  id: string;
  value: OverviewValue;
  section: Section;
  read: SubjectRead;
}) {
  const literary = useContext(SubjectDetailContext);
  const title = m.subject_about({}, { locale: value.locale as never });
  const options = { locale: value.locale as never };
  const session = useSession();
  const choiceSet = synopsisChoices(read.subject, value.contentLanguage ?? value.locale);
  const legacyCandidate =
    choiceSet.kind === 'not-admitted' ? selectedSummary(read.subject, value.locale, read.documents) : undefined;
  const legacyReference = summaryRetryReference(legacyCandidate);
  const choices =
    choiceSet.kind === 'ready'
      ? choiceSet.choices
      : legacyCandidate
        ? [
            {
              statement: legacyCandidate.statement,
              language: legacyCandidate.language,
              ...(legacyReference?.documentId ? { documentId: legacyReference.documentId } : {}),
              ...(legacyReference?.digest ? { digest: legacyReference.digest } : {}),
            },
          ]
        : [];
  const defaultId = choiceSet.kind === 'ready' ? choiceSet.selectedId : legacyCandidate?.statement.id;
  const revision = subjectRevision(read.subject);
  // PageData rebuilds section wrappers as siblings settle. Keep the choice and disclosure
  // for this admitted response, independently of the stricter in-flight retry lifetime.
  const sourceKey = useMemo(
    () => crypto.randomUUID(),
    [
      id,
      read,
      read.subject.id,
      read.subject.context,
      read.subject.release,
      value.locale,
      value.contentLanguage,
      value.context?.id ?? read.subject.context,
      value.realm ?? null,
      value.releaseDigest ?? null,
      revision ?? null,
      value.reader.spoilerLevel,
      value.reader.suitability,
      value.cacheReader,
      session.state,
      session.subject,
      session.csrfToken,
    ],
  );
  const [selectionState, setSelectionState] = useState<{
    sourceKey: string;
    candidateId: string;
    expanded: boolean;
  } | null>(null);
  const requestedId = selectionState?.sourceKey === sourceKey ? selectionState.candidateId : defaultId;
  const selectedChoice =
    choices.find((choice) => choice.statement.id === requestedId) ??
    choices.find((choice) => choice.statement.id === defaultId);
  const selectedId = selectedChoice?.statement.id;
  const candidateChoices = literary ? choices.filter(({ language }) => language === selectedChoice?.language) : choices;
  const synopsisItems = synopsisOptions(candidateChoices, value.locale);
  const [returnIntent, setReturnIntent] = useState<{ sourceKey: string; focus: 'reading' | 'evidence' }>();
  const returnedFocus = returnIntent?.sourceKey === sourceKey ? returnIntent.focus : undefined;
  const [changedReturn, setChangedReturn] = useState<string>();
  const choicesRef = useRef(choices);
  choicesRef.current = choices;
  const expectedContext = value.context?.id ?? read.subject.context;
  useEffect(() => {
    const restore = () => {
      const descriptor = summaryReadingReturn(window.location.hash);
      if (!window.location.hash.startsWith('#subject-summary-reading?')) return;
      const changed = () => {
        setSelectionState(null);
        setChangedReturn(sourceKey);
        setReturnIntent({ sourceKey, focus: 'reading' });
      };
      if (
        !descriptor ||
        descriptor.locale !== value.locale ||
        descriptor.context !== expectedContext ||
        descriptor.realm !== value.realm ||
        (descriptor.subjectRelease !== undefined && descriptor.subjectRelease !== read.subject.release) ||
        descriptor.release !== value.releaseDigest ||
        descriptor.source !== revision
      ) {
        changed();
        return;
      }
      const match = choicesRef.current.find((choice) => synopsisReturnMatches(choice, descriptor));
      if (!match) {
        changed();
        return;
      }
      setChangedReturn(undefined);
      setSelectionState({
        sourceKey,
        candidateId: match.statement.id,
        expanded: descriptor.expanded ?? false,
      });
      setReturnIntent({ sourceKey, focus: descriptor.focus ?? 'reading' });
    };
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [expectedContext, read.subject.id, revision, sourceKey, value.locale, value.realm, value.releaseDigest]);
  const reference = summaryRetryReference(selectedChoice);
  const target = useMemo<SummaryRetryTarget | null>(
    () => (reference && selectedChoice ? { ...reference, subjectId: read.subject.id, locale: value.locale } : null),
    [
      section,
      value.sections,
      value.cacheReader,
      value.reader,
      value.context,
      value.realm,
      value.locale,
      value.subject,
      value.viewer,
      value.releaseDigest,
      session.state,
      session.subject,
      read.subject.id,
      read.subject.context,
      sourceKey,
      revision,
      selectedChoice?.statement.id,
      reference?.statementId,
      reference?.documentId,
      reference?.digest,
      reference?.language,
    ],
  );
  const controller = useRef<SummaryRetryController | null>(null);
  if (!controller.current) controller.current = createSubjectTextRetryController<SummaryRetryTarget>();
  controller.current.select(target);
  useEffect(() => () => controller.current?.retire(target ?? undefined), [target]);
  const [retryState, setRetryState] = useState<SummaryRetryState | null>(null);
  const retryDocument = useRef<{
    target: SummaryRetryTarget;
    attempt: SubjectTextRetryToken<SummaryRetryTarget>;
    document: unknown;
  } | null>(null);
  if (retryDocument.current?.target !== target) retryDocument.current = null;
  useEffect(() => {
    setRetryState((current) => (current && current.target !== target ? null : current));
  }, [target]);
  const activeRetry = retryState?.target === target ? retryState : null;
  const freshBody =
    activeRetry?.status === 'read' &&
    retryDocument.current?.target === target &&
    retryDocument.current?.attempt === activeRetry.attempt &&
    target &&
    selectedChoice &&
    summaryDocumentMatches(retryDocument.current.document, target)
      ? statementDocument(read.subject.id, selectedChoice.statement, {
          [selectedChoice.statement.id]: retryDocument.current.document,
        })
      : undefined;
  const selectedDocument = selectedChoice
    ? (statementDocument(read.subject.id, selectedChoice.statement, read.documents) ?? freshBody)
    : freshBody;
  const spoilered = !!selectedChoice && spoilerLevel(selectedChoice.statement) > value.reader.spoilerLevel;
  useEffect(() => {
    if (!returnedFocus) return;
    if (returnedFocus === 'evidence' && choiceSet.kind === 'ready' && selectedDocument && !spoilered) return;
    setReturnIntent(undefined);
    document.getElementById('subject-summary-reading')?.focus();
  }, [returnedFocus, choiceSet.kind, selectedDocument, spoilered]);
  const expanded =
    selectionState?.sourceKey === sourceKey && selectionState.candidateId === selectedId
      ? selectionState.expanded
      : false;
  const onRetry = target
    ? (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        const attempt = controller.current?.begin(target);
        if (!attempt) return;
        setRetryState({ target, attempt, status: 'pending' });
        void readPublicSubjectDocument({
          data: {
            documentId: target.documentId,
            locale: target.locale,
            realm: value.realm,
            reader: value.cacheReader ?? null,
          },
          signal: attempt.signal,
        })
          .then((result) => {
            if (!controller.current?.isCurrent(attempt)) return;
            let admitted = false;
            if (result.ok && summaryDocumentMatches(result.document, target)) {
              retryDocument.current = { target, attempt, document: result.document };
              admitted = true;
            }
            const next: SummaryRetryState = {
              target,
              attempt,
              status: admitted ? 'read' : 'failed',
            };
            setRetryState((current) => (current?.attempt === attempt ? next : current));
          })
          .catch(() => {
            if (controller.current?.isCurrent(attempt))
              setRetryState((current) =>
                current?.attempt === attempt ? { target, attempt, status: 'failed' } : current,
              );
          })
          .finally(() => {
            controller.current?.finish(attempt);
          });
      }
    : undefined;
  const selectedUnavailable = !!selectedChoice && choiceSet.kind !== 'not-admitted' && !reference;
  const failed = activeRetry?.status === 'failed';
  const legacyUnavailable =
    choiceSet.kind === 'not-admitted' &&
    ((!!selectedChoice && !selectedDocument && !reference) ||
      (!legacyCandidate &&
        (read.subject.statements[SUMMARY_PROPERTY] ?? []).some(
          (statement) => statement.rank !== 'deprecated' && statement.value.type === 'value',
        )));
  const missing = !!selectedChoice && !selectedDocument && !selectedUnavailable && !failed && !legacyUnavailable;
  const selectorUnavailable = choiceSet.kind === 'unavailable';
  // Detail headers already show the localized identity term alongside the title.
  const description =
    selectedDocument || literary
      ? undefined
      : pageText(read.subject.descriptions, value.contentLanguage ?? value.locale, originalLanguage(read.subject));
  const descriptionText = description?.text;
  // A single fallback is the introduction. If versions compete, explain
  // why the particular choice has no text. A retryable document keeps its own recovery.
  const descriptionOnly =
    candidateChoices.length === 1 &&
    (descriptionText || (literary && Object.values(read.subject.descriptions).some(Boolean)));
  const { facts = null, tags = null } = value.about ?? {};
  const documentFallbackHref =
    viewHref(value, 'details') ??
    subjectViewHref({ id: read.subject.id, label: value.subjectLabel || value.unlabelled }, value.locale, 'details');
  if (
    !selectedChoice &&
    !missing &&
    !selectedUnavailable &&
    !failed &&
    !legacyUnavailable &&
    !selectorUnavailable &&
    !descriptionText &&
    !facts &&
    !tags
  )
    return null;
  const readingHref = subjectHref(
    { id: read.subject.id, label: value.subjectLabel || value.unlabelled },
    value.locale,
  ).href;
  const returnAddress = (focus: 'reading' | 'evidence' = 'reading') => {
    if (!selectedChoice || !target || !selectedDocument) return undefined;
    const url = new URL(readingHref, 'https://rezics.invalid');
    if (value.realm) url.searchParams.set('realm', value.realm);
    const hash = summaryReadingFragment({
      candidateId: target.statementId,
      documentId: target.documentId,
      digest: target.digest,
      language: target.language,
      locale: value.locale,
      context: expectedContext,
      subjectRelease: read.subject.release,
      ...(value.realm ? { realm: value.realm } : {}),
      ...(value.releaseDigest ? { release: value.releaseDigest } : {}),
      ...(revision ? { source: revision } : {}),
      ...(expanded ? { expanded: true } : {}),
      focus,
    });
    if (!hash) return undefined;
    return `${url.pathname}${url.search}${hash}`;
  };
  const readingReturn = returnAddress('reading');
  const sourceReturn = returnAddress('evidence');
  const sourcesHref = `${readingHref}/sources${value.realm ? `?${new URLSearchParams({ realm: value.realm })}` : ''}`;
  const exactSourcesHref = sourceReturn && synopsisVisitHref(sourcesHref, sourceReturn, value.locale);
  const passage =
    selectedDocument && selectedChoice ? (
      <div className="space-y-1">
        <SummaryPassage
          key={`${sourceKey}/${selectedChoice.statement.id}`}
          document={selectedDocument}
          language={selectedChoice.language}
          value={value}
          expanded={expanded}
          onExpandedChange={(open) =>
            setSelectionState({ sourceKey, candidateId: selectedChoice.statement.id, expanded: open })
          }
        />
      </div>
    ) : null;
  const currentAction = value.viewer;
  const adviceMatches = !!(
    currentAction &&
    currentAction.context === expectedContext &&
    ((currentAction.state === 'anonymous' && session.state === 'signed-out') ||
      (currentAction.state === 'account' &&
        session.state === 'signed-in' &&
        currentAction.account &&
        currentAction.account === session.subject))
  );
  const advice =
    choiceSet.kind === 'ready' && selectedChoice
      ? session.state === 'signed-out'
        ? 'sign-in'
        : !adviceMatches || session.state !== 'signed-in'
          ? 'unavailable'
          : currentAction?.actions.statementPropose === 'allowed'
            ? 'allowed'
            : currentAction?.actions.statementPropose === 'denied'
              ? 'denied'
              : 'unavailable'
      : 'none';
  const authoredHref =
    selectedChoice && readingReturn
      ? synopsisVisitHref(
          `${subjectHref({ id: read.subject.id, label: value.subjectLabel || value.unlabelled }, value.locale).href}/authored?${new URLSearchParams({ property: SUMMARY_PROPERTY })}`,
          readingReturn,
          value.locale,
        )
      : undefined;
  const blurredExcerpt = spoilered && selectedDocument ? summaryExcerpt(selectedDocument, literary).text : undefined;
  const reading = (
    <>
      {passage}
      {selectedChoice && selectedDocument && (
        <SynopsisSources
          subject={read.subject.id}
          statement={selectedChoice.statement}
          document={selectedDocument}
          actions={
            advice === 'none'
              ? undefined
              : {
                  advice,
                  readingReturn,
                  exactSourcesHref,
                  authoredHref,
                  onReturn: returnedFocus === 'evidence' ? () => setReturnIntent(undefined) : undefined,
                }
          }
        />
      )}
    </>
  );
  return (
    <OverviewSection
      id={id}
      data-slot="subject-summary"
      headingId={`${id}-title`}
      title={title}
      className={literary ? `${anchorClass} [&>[data-slot=subject-section-heading]]:sr-only` : anchorClass}
    >
      {choiceSet.kind === 'ready' && candidateChoices.length > 1 && selectedChoice && (
        <div className="max-w-prose space-y-2">
          <label htmlFor={`${id}-synopsis-choice`} className="block text-sm font-medium">
            {m.subject_synopsis_choice({}, options)}
          </label>
          <SharedSelect.Select
            value={selectedChoice.statement.id}
            items={synopsisItems}
            onValueChange={(value) => {
              if (value === null) return;
              setRetryState(null);
              setReturnIntent(undefined);
              retryDocument.current = null;
              setSelectionState({ sourceKey, candidateId: value, expanded: false });
            }}
          >
            <SharedSelect.SelectTrigger id={`${id}-synopsis-choice`} className="w-full px-3 text-sm">
              <SharedSelect.SelectValue />
            </SharedSelect.SelectTrigger>
            <SharedSelect.SelectContent>
              <SharedSelect.SelectGroup>
                {synopsisItems.map(({ value, label }) => (
                  <SharedSelect.SelectItem key={value} value={value}>
                    {label}
                  </SharedSelect.SelectItem>
                ))}
              </SharedSelect.SelectGroup>
            </SharedSelect.SelectContent>
          </SharedSelect.Select>
        </div>
      )}
      {changedReturn === sourceKey && <p role="status">{m.subject_synopsis_return_changed({}, options)}</p>}
      {selectorUnavailable && <p role="status">{m.subject_synopsis_choices_unavailable({}, options)}</p>}
      <div id="subject-summary-reading" tabIndex={-1} className="scroll-mt-32 focus-visible:outline-2">
        {legacyUnavailable && <SubjectReadingState locale={value.locale} href={documentFallbackHref} />}
        {selectedUnavailable && !descriptionOnly && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.subject_synopsis_unavailable({}, options)}
          </p>
        )}
        {(missing || failed) && (
          <SubjectReadingState
            locale={value.locale}
            href={documentFallbackHref}
            onRetry={onRetry}
            retryLabel={m.subject_synopsis_retry({}, options)}
            message={
              failed
                ? m.subject_synopsis_failed({}, options)
                : activeRetry?.status === 'pending'
                  ? m.subject_synopsis_loading({}, options)
                  : m.subject_synopsis_missing({}, options)
            }
            busy={activeRetry?.status === 'pending'}
          />
        )}
        {selectedChoice &&
          (spoilered ? (
            <SpoilerBlur
              key={JSON.stringify([
                sourceKey,
                selectedChoice.statement.id,
                selectedChoice.digest,
                Reflect.get(selectedChoice.statement, 'rezics'),
              ])}
              label={value.spoilerShow}
              hideLabel={value.labels.spoilerHide}
              resetKey={value.reader.spoilerLevel}
              placeholder={
                blurredExcerpt ? (
                  <p lang={selectedChoice.language} className="max-w-prose whitespace-pre-line wrap-anywhere">
                    {blurredExcerpt}
                  </p>
                ) : null
              }
              defer
            >
              {reading}
            </SpoilerBlur>
          ) : (
            reading
          ))}
      </div>
      {description && descriptionText && (
        <div className="space-y-1">
          {(missing ||
            failed ||
            selectorUnavailable ||
            legacyUnavailable ||
            (selectedUnavailable && !descriptionOnly)) && (
            <p className="text-sm font-medium">{m.subject_short_description({}, options)}</p>
          )}
          <DescriptionPassage
            book={literary}
            key={`${read.subject.id}/${value.locale}/${read.subject.context}/${description.lang}`}
            text={descriptionText}
            language={description.lang}
            locale={value.locale}
          />
        </div>
      )}
      {!value.about?.bookDetails && facts}
      {tags}
      {value.readingView !== 'details' &&
        (value.readingView !== 'overview' || !!value.account || !value.pageTarget) &&
        !value.about?.bookDetails &&
        (!literary || facts || tags) &&
        viewHref(value, 'details') && (
          <p className="text-sm">
            <a
              className={`${linkClass} ${linkColor} inline-flex items-center gap-1.5`}
              href={viewHref(value, 'details')!}
            >
              {value.details}
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            </a>
          </p>
        )}
    </OverviewSection>
  );
}

/**
 * Standalone About sections without a synopsis can use the short description as a fallback.
 * A synopsis above the reader's spoiler level waits behind a reveal.
 */
export function Summary(props: Record<string, unknown>) {
  const state = useOverview(props.id);
  if (!state) return null;
  const { value, section } = state;
  if (!section) return null;
  const id = String(props.id);
  const read = subjectRead(section);
  if (!read)
    return (
      <Failed
        slot="subject-summary"
        id={id}
        title={m.subject_about({}, { locale: value.locale as never })}
        locale={value.locale}
      />
    );
  return <SummaryContent id={id} value={value} section={section} read={read} />;
}

export function RatingSummary(props: Record<string, unknown>) {
  const rating = useContext(SubjectRatingContext);
  const detail = useContext(SubjectDetailContext);
  const page = useContext(OverviewContext);
  // The Reviews list owns its chart and filters. A Realm list may have no published figure.
  if (page?.readingView === 'reviews') return null;
  const body = <RatingSummaryBody {...props} />;
  if ((!detail && !rating) || !page) return body;
  return (
    <NativeDisclosure label={m.work_rating_explore({}, { locale: page.locale as never })}>
      {rating ? <RatingControlContext value={null}>{body}</RatingControlContext> : body}
    </NativeDisclosure>
  );
}

function RatingSummaryBody(props: Record<string, unknown>) {
  const value = useContext(OverviewContext);
  if (!value?.subject) return null;
  if (!value.account && value.readingView === 'overview' && isAssetShelf(value.subjectType)) {
    if (value.readerPreferencesPending) return null;
    const realm = value.context?.population.kind === 'realm' ? value.context.population.id : undefined;
    const visit = { subjectId: value.subject, locale: value.locale, realm, domain: 'asset' as const };
    return (
      <div id={String(props.id)} className={anchorClass}>
        <WorkRatingSourcesProvider key={JSON.stringify(visit)} {...visit}>
          <WorkRatings anchor="work-rating-sources" {...visit} reviewsHref={value.reviewsHref} />
        </WorkRatingSourcesProvider>
      </div>
    );
  }
  if (value.context?.population.kind === 'realm')
    return (
      <Failed
        slot="rating-summary"
        id={String(props.id)}
        title={m.subject_ratings({}, { locale: value.locale as never })}
        locale={value.locale}
      />
    );
  return (
    <div id={String(props.id)} className={anchorClass}>
      <RatingsSection
        id={typeof props.id === 'string' ? props.id : 'ratings'}
        subject={value.subject}
        locale={value.locale}
      />
    </div>
  );
}

const emptyCommunityAuthors = {};

function CommunityList({ kind, ...props }: Record<string, unknown> & { kind: 'review' | 'discussion' }) {
  const state = useOverview(props.id);
  const node = String(props.id);
  const data = useSubjectCommunity(kind, node);
  const subject = state?.value.subject;
  const section = state?.section;
  const fallbackBody = section?.ok ? section.body : undefined;
  const fallbackRegion = useMemo(
    () => composedCommunityRegion(fallbackBody !== undefined ? { status: 200, body: fallbackBody } : undefined),
    [fallbackBody],
  );
  const standaloneNow = useRef<string | undefined>(undefined);
  standaloneNow.current ??= new Date().toISOString();
  if (!state || !subject) return null;
  const { value } = state;
  const view = kind === 'review' ? 'reviews' : 'discussion';
  const paged = props.paged === true;
  const destination = viewHref(value, view);
  if (!destination) return null;
  const href =
    kind === 'review' &&
    paged &&
    value.currentHref &&
    new URL(value.currentHref, 'https://rezics.invalid').searchParams.has('reviewPlace') &&
    data?.region.request
      ? placedReviewsHref(destination, data.region.request.place)
      : destination;
  // A continued document deliberately leaves unrelated groups unrequested.
  if (section && !section.ok && section.status === 204) return <StreamLink value={value} view={view} node={node} />;
  return (
    <div id={node} className={anchorClass}>
      <SubjectCommunityRegion
        id={node}
        node={node}
        kind={kind}
        region={data?.region ?? fallbackRegion}
        authors={data?.authors ?? emptyCommunityAuthors}
        now={data?.now ?? standaloneNow.current}
        subject={{ id: subject, label: value.subjectLabel ?? value.unlabelled }}
        locale={value.locale}
        href={href}
        {...(kind === 'discussion' && !value.account && !value.realm && value.context?.population.kind !== 'realm'
          ? { questionsHref: viewHref(value, 'questions') }
          : {})}
        {...(value.currentHref !== undefined ? { currentHref: value.currentHref } : {})}
        paged={paged}
      />
    </div>
  );
}

export function ThreadList(props: Record<string, unknown>) {
  return <CommunityList {...props} kind="discussion" />;
}

export function ReviewList(props: Record<string, unknown>) {
  return <CommunityList {...props} kind="review" />;
}

/** Reviewed records retain their own licence and attribution, independently of references. */
function sourceRecordRow(value: unknown): {
  name: string;
  url: string;
  licence?: { id: string; url?: string };
  attribution?: string;
} | null {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.url !== 'string') return null;
  const licence =
    isRecord(value.licence) && typeof value.licence.id === 'string'
      ? {
          id: value.licence.id,
          ...(typeof value.licence.url === 'string' ? { url: value.licence.url } : {}),
        }
      : undefined;
  return {
    name: value.name,
    url: value.url,
    ...(licence ? { licence } : {}),
    ...(typeof value.attribution === 'string' && value.attribution ? { attribution: value.attribution } : {}),
  };
}

export function SourcesSection({
  value,
  sources,
  id = 'subject-sources',
}: {
  value: OverviewValue;
  sources: Sources;
  id?: string;
}) {
  const Link = value.link;
  const profile = value.account && value.profile?.id === value.account.id ? value.profile : undefined;
  const credit = profile ? coverSource(profile.avatar) : sources.credit;
  const gallerySource = useGallerySource(value.locale);
  const active = useSynopsisSources();
  const imageLabel = profile
    ? m.settings_profile_avatar({}, { locale: value.locale as never })
    : value.labels.cover.credit || value.cover;
  const records = sources.records.map(sourceRecordRow).filter((record) => record !== null);
  const { selection } = sources;
  const primary = selection && selection.id === value.subject;
  const synopsis = primary ? active : undefined;
  const fields = useMemo(() => {
    if (!selection) return [];
    if (!synopsis) return selection.fields;
    const rest = selection.fields.filter(({ property }) => property !== SUMMARY_PROPERTY);
    if (!synopsis.statement) return rest;
    const facts = sourceFact(synopsis.statement, selection.related, selection.labelFor, true);
    return [{ property: SUMMARY_PROPERTY, label: selection.labelFor(SUMMARY_PROPERTY), facts }, ...rest];
  }, [selection, synopsis]);
  const options = { locale: value.locale as never };
  const reading = selection && { related: selection.related, locale: value.locale, link: Link };
  const detail = primary && selection?.detailSources?.id === id ? selection.detailSources : undefined;
  const bibliography = useMemo(() => detail?.bibliography ?? bibliographyIndex(fields, true), [detail, fields]);
  const references = bibliography.rows.length > 0;
  const anchorPrefix = `${id}-reference-`;
  const footnotes =
    detail?.footnotes || synopsis?.document?.doc.content?.some((block) => block.type === 'footnoteDefinition');
  const credits = !!credit || !!gallerySource || records.length > 0;
  const href = primary && viewHref(value, 'sources');
  const full = href && (fields.length || credits || synopsis?.content || footnotes) ? href : null;
  const visit = JSON.stringify([
    selection?.id,
    selection?.revision,
    value.context?.id,
    value.realm,
    value.cacheReader,
    value.locale,
    value.reader.spoilerLevel,
    synopsis?.statement?.id,
  ]);
  if (href && !full && value.readingView) {
    // A profile's own biography is not a catalogue statement. Identify the linked entry explicitly.
    const subject = profile?.subject;
    if (value.account && (!subject || subject.id !== value.subject)) return null;
    return (
      <Link href={href} className="ui-touch-target text-sm font-medium text-primary underline underline-offset-4">
        {subject ? m.profile_reading_sources({ name: subject.label }, options) : m.sources_open_detail({}, options)}
      </Link>
    );
  }
  if (!credits && !full && !fields.length && !synopsis?.content && !footnotes) return null;
  return (
    <OverviewSection
      id={id}
      data-slot="subject-sources"
      headingId={`${id}-title`}
      title={value.sources}
      headingClassName="text-xl font-semibold tracking-tight in-data-[heading-scale=lg]:text-2xl"
      href={full && references ? `${full}#references` : full}
      link={Link}
      className={`space-y-5 border-t border-border/60 pt-5 ${anchorClass}`}
    >
      {reading && (
        <>
          <SubjectNotes
            key={visit}
            {...reading}
            fields={fields}
            preview={{
              anchorPrefix,
              numbers: bibliography.numbers,
              notes: detail?.notes,
              notePrefix: detail?.notePrefix,
            }}
          >
            {footnotes && <SynopsisFootnoteOutlet />}
          </SubjectNotes>
          {(references || synopsis?.content) && (
            <div className="min-w-0 space-y-2">
              {references && <h3 className="text-base font-medium">{m.sources_references({}, options)}</h3>}
              {references && (
                <SubjectBibliography key={visit} {...reading} anchorPrefix={anchorPrefix} index={bibliography} />
              )}
              {synopsis?.content}
            </div>
          )}
          <SubjectResourceLinks {...reading} fields={fields} preview />
        </>
      )}
      {credits && (
        <div className={selection ? 'space-y-2 border-t border-border/60 pt-4' : undefined}>
          {selection && <h3 className="text-base font-medium">{m.sources_credits({}, options)}</h3>}
          <ul
            data-slot="source-credits"
            aria-label={m.sources_credits({}, options)}
            className="min-w-0 space-y-2 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
          >
            {credit && (
              <li>
                <CoverCreditLine credit={credit} label={imageLabel} via={value.coverVia} />
              </li>
            )}
            {gallerySource}
            {records.map((record, index) => (
              <li key={index}>
                <h3 className="inline font-medium text-foreground">
                  {webUrl(record.url) ? (
                    <a
                      className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      rel="noopener noreferrer nofollow"
                      href={record.url}
                    >
                      <bdi>{record.name}</bdi>
                    </a>
                  ) : (
                    <bdi>{record.name}</bdi>
                  )}
                </h3>
                {record.licence && (
                  <span>
                    {' · '}
                    {value.licence}{' '}
                    {record.licence.url && webUrl(record.licence.url) ? (
                      <a
                        className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        rel="noopener noreferrer nofollow"
                        href={record.licence.url}
                      >
                        <bdi>{record.licence.id}</bdi>
                      </a>
                    ) : (
                      <bdi>{record.licence.id}</bdi>
                    )}
                  </span>
                )}
                {record.attribution && (
                  <>
                    {' '}
                    · <bdi>{record.attribution}</bdi>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </OverviewSection>
  );
}

export function Sources(props: Record<string, unknown>) {
  const state = useOverview(props.id);
  if (!state?.section) return null;
  const { value, section } = state;
  const id = String(props.id);
  if (!section.ok || !section.sources)
    return <Failed slot="subject-sources" id={id} title={value.sources} locale={value.locale} />;
  return <SourcesSection value={value} sources={section.sources} id={id} />;
}

export function OutgoingRelations(props: Record<string, unknown>) {
  const value = useContext(OverviewContext);
  const options = { locale: (value?.locale ?? 'en') as never };
  return LinkSection(
    props,
    'outgoing-relations',
    props.property === 'schema:exampleOfWork' ? m.subject_work({}, options) : m.subject_relations({}, options),
    'relations',
    true,
  );
}
