import { PAGE_GLOBAL_CONTEXT, type SelectedContext, type PageRead } from '@rezics/composition';
import { createContext, useContext, type ReactNode } from 'react';
import type { WorkPublicationReading } from './work-publication';
import type { Subject } from '../../subject/read-contract';
import type { CoverRatio } from '@rezics/ui/cover';
import type { ReleasedRelationDirectionResult } from '@rezics/definitions';
import type { RelationDefinition } from '../../subject/relations';
import type { QualifiedNote } from '../../subject/qualified-relations';
import type { Reader } from '../../subject/reader';
import type { SubjectSummary } from '../../media/summary';
import type { CreditAssertion } from '../catalogue/credit-inspection/model';
import type { LiteraryWindow } from '../catalogue/literary-reader/model';
import type { MemberPageTarget } from './member-list-query';
import type { AccountProfile } from './account-profile-reading';
import type { ValueLabels } from './values';
import type { pageText, PageLink, Snak, OverviewSources as Sources } from './shared';
import type { RelationEvidenceSlot } from './relation-evidence-address';
import { subjectViewHref } from '../../subject/load-subject';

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

export type OverviewValue = {
  locale: string;
  readingView?: string;
  /** The first ReviewList, or the one requested for continuation. */
  reviewNode?: string | undefined;
  readerPreferencesPending?: boolean | undefined;
  hasSynopsis?: boolean;
  /** The watch page already provides a disclosure around the complete description. */
  summaryInDescription?: boolean;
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

/** What a row of related subjects needs from its page; the full relations view supplies the same fields. */
export type RowValue = Pick<
  OverviewValue,
  'locale' | 'link' | 'reader' | 'labels' | 'unlabelled' | 'spoilerShow' | 'ratio' | 'context'
>;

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

/** Page-section context lives in this leaf so data components can read it without joining the overview cycle. */
export const OverviewContext = createContext<OverviewValue | null>(null);

export const WorkPublicationContext = createContext<WorkPublicationReading>(undefined);

type SeriesMembership = Pick<LiteraryWindow, 'rows' | 'state' | 'withheld'> & {
  key: string;
  native: Pick<LiteraryWindow['native'], 'node' | 'count'>;
};

export const SeriesMembershipContext = createContext<SeriesMembership | undefined>(undefined);

/** A refreshed or standalone reader still owns its complete projection. */
export function useWorkPublicationStatements(subject: Subject | null | undefined) {
  const current = useContext(WorkPublicationContext);
  if (!current || !subject) return;
  const lead = current.subject;
  if (
    lead.id === subject.id &&
    lead.context === subject.context &&
    lead.release === subject.release &&
    lead.revision === subject.revision
  )
    return current.statements;
}

// Local secondary panels share a document with the overview and its public fragment targets.
export const LocalPanelPrefix = createContext('');

export function usePanelAnchor(node: string) {
  return useContext(LocalPanelPrefix) + node;
}

export function viewHref(value: OverviewValue, view: string, property?: string): string | null {
  if (
    value.agentBase !== undefined &&
    property === undefined &&
    (view === 'discussion' || view === 'posts' || view === 'reviews' || view === 'collections')
  )
    return `${value.agentBase}/${view}`;
  const href = value.subject
    ? subjectViewHref(
        { id: value.subject, label: value.subjectLabel || value.unlabelled },
        value.locale,
        view,
        property === undefined ? '' : `?property=${encodeURIComponent(property)}`,
      )
    : null;
  // The review link follows the response's place. Other Subject views keep the requested selector.
  if (view === 'reviews' && value.context?.population.kind === 'global') return href;
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  if (!href || !realm) return href;
  return `${href}${href.includes('?') ? '&' : '?'}realm=${encodeURIComponent(realm)}`;
}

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
