import type { TermsPageAuthority } from './semantic-render-port';
import type {
  SelectedContext,
  PageContinuation,
  SubjectReviewQuery,
  SubjectThreadSort,
  View,
} from '@rezics/composition';
import type { Release, ReleasedRelationDirectionResult } from '@rezics/definitions';
import type { NativePageBody } from './page-read-failure';
import type { SubjectStreams } from './subject-streams';
import type { SubjectCommunity } from './subject-community';
import type { PageDocument } from './render';
import type { SoftwareCurrent } from '../catalogue/software-releases/model';

/** One finite relation page already included in the ordinary composed read. */
export type ProfileRelationPage = {
  property: string;
  direction: 'forward' | 'inverse';
  rows: readonly unknown[];
  next?: string;
  complete: boolean;
};

export type ProfileBound = Pick<ProfileRelationPage, 'property' | 'next' | 'complete'> & { loaded: number };

export type SubjectPageData = {
  /** Optional current Terms operation advice, independent of public names and subject-level actions. */
  termsAuthority?: TermsPageAuthority;
  /** The subject the page is for; an agent page always has one, a route page none. */
  subject: string | null;
  /** The account an agent page is for, as the page read named it. */
  account?: { id: string; handle: string };
  /** The verified public overview identity for a named account view. */
  accountProfileSource?: Record<string, unknown>;
  context?: SelectedContext | undefined;
  /** The requested selector survives a native Global fallback without inventing Realm metadata. */
  requestedRealm?: string | undefined;
  /** Exact supplied Board operand; it selects Subject-thread entry and grants nothing. */
  board?: string | undefined;
  /** Requested Board operand retained for reader-cache identity; it grants nothing. */
  requestedBoard?: string | undefined;
  sort?: SubjectThreadSort;
  reviewQuery?: SubjectReviewQuery;
  /** BFF cache identity of this reading; never native read authority. */
  requestedReader?: string | null | undefined;
  continuation?: PageContinuation | undefined;
  streams?: SubjectStreams | undefined;
  community?: SubjectCommunity;
  softwareCurrent?: SoftwareCurrent;
  /** A Game Contents visit reuses the matched overview's inverse release window. */
  gameReleaseWindow?: { status: number; body: unknown };
  profile: string;
  template: { scope: 'base' | 'generic' | 'route' | 'type'; key: string | null };
  document: PageDocument;
  /** Named view requested from the native reader. The ordinary default is Overview. */
  requestedView?: View;
  /** The views the subject's templates define; absent when the kernel did not say. */
  views?: string[];
  /** Bounded active file/group vocabulary carried by the native page response. */
  catalogue?: {
    state: 'released' | 'unsupported' | 'unavailable';
    type: string;
    digest?: string;
    definitions?: Pick<Release, 'types' | 'properties'>;
    directions?: ReleasedRelationDirectionResult[];
  };
  /** Display vocabulary for a Zone asset, game or Event. It cannot opt the page into other native projections. */
  zoneSubjectVocabulary?: SubjectPageData['catalogue'];
  /** Caller-bound native action state; page responses containing it are private and no-store. */
  viewer?: NativePageBody['viewer'];
  /** Native Access envelope for the selected subject; private and no-store with viewer. */
  actions?: NativePageBody['actions'];
  reads: Record<string, { status: number; body: unknown; retryAt?: number; headers?: Record<string, string> }>;
};

/** The context the page's reads are planned in. */
export function pageContext(
  page: Pick<
    SubjectPageData,
    'subject' | 'account' | 'context' | 'continuation' | 'board' | 'sort' | 'reviewQuery' | 'streams'
  >,
) {
  return {
    subject: page.subject,
    account: page.account ?? null,
    ...(page.streams?.selected ? { stream: page.streams.selected } : {}),
    ...(page.context ? { context: page.context } : {}),
    ...(page.board ? { board: page.board } : {}),
    ...(page.sort ? { sort: page.sort } : {}),
    ...(page.reviewQuery ? { reviewQuery: page.reviewQuery } : {}),
    ...(page.continuation ? { continuation: page.continuation } : {}),
  };
}
