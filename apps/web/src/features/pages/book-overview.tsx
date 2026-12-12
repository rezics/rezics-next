import { useContext, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { platformRegistry } from '@rezics/composition';
import type { PageDocument } from './render';
import { OverviewContext } from './overview-context';
export { BookOverviewAuthor } from './book-overview-author';
import { projectReadingDocument, readingOverviewDocument } from './reading-overview';

// Retain the installed Book consumer contract while all reading domains use the same presentation policy.
export {
  ReadingOverviewContext as BookOverviewContext,
  READING_REVIEW_PREVIEW_LIMIT as BOOK_REVIEW_PREVIEW_LIMIT,
  ReadingOverviewRoot as BookOverviewRoot,
  ReadingOverviewSections as BookOverviewSections,
} from './reading-overview';

export function isBookOverview(type: string | undefined, view: string, account: boolean, literary = false): boolean {
  return !account && (literary || type === 'schema:Book') && view === 'overview';
}
export const bookOverviewDocument = readingOverviewDocument;

/** The mounted reader owns these exact native nodes; unrelated composition stays in its original order. */
export function literaryDetailDocument(document: PageDocument, ownedNodes: ReadonlySet<string>): PageDocument {
  return projectReadingDocument(document, (node) => ownedNodes.has(node.props.id));
}

type ReadingNode = PageDocument['content'][number];

const editionProperties = new Set(['schema:exampleOfWork', 'schema:workExample', 'rezics:representativeEdition']);

export const bookCreditProperties = [
  'schema:author',
  'schema:creator',
  'schema:editor',
  'schema:translator',
  'schema:illustrator',
  'schema:contributor',
];

function bookReadingNodes(document: PageDocument, includes: (node: ReadingNode) => boolean) {
  return projectReadingDocument(document, (node) => {
    if (node.type === 'Slot' && node.props.name === 'header') return true;
    const layout = platformRegistry.components.find(({ type }) => type === node.type)?.slots?.length;
    return !layout && !includes(node);
  });
}

function findReadingNode(content: readonly ReadingNode[], matches: (node: ReadingNode) => boolean): string | undefined {
  for (const node of content) {
    if (matches(node)) return node.props.id;
    const slots = platformRegistry.components.find(({ type }) => type === node.type)?.slots ?? [];
    for (const slot of slots) {
      const children = node.props[slot] as ReadingNode[] | undefined;
      const match = children && findReadingNode(children, matches);
      if (match !== undefined) return match;
    }
  }
}

/** Rearrange only leaves already requested by the mounted composition. */
export function bookOverviewParts(document: PageDocument, edition: boolean) {
  const similarNode = findReadingNode(
    document.content,
    (node) => node.type === 'OutgoingRelations' && node.props.property === 'rezics:bangumiRelatedTo',
  );
  return {
    similarNode,
    authorNode: findReadingNode(
      document.content,
      (node) => node.type === 'Credits' && node.props.property === 'schema:author',
    ),
    editions: bookReadingNodes(
      document,
      (node) =>
        (node.type === 'SubjectList' && editionProperties.has(String(node.props.property))) ||
        (edition && node.type === 'OutgoingRelations' && node.props.property === 'schema:exampleOfWork'),
    ),
    related: bookReadingNodes(
      document,
      (node) =>
        node.type === 'RelationGroups' ||
        (node.type === 'OutgoingRelations' &&
          node.props.property !== 'schema:exampleOfWork' &&
          node.props.id !== similarNode),
    ),
  };
}

export function BookOverviewLead({
  identity,
  menu,
  cover,
  actions,
  children,
}: {
  identity: ReactNode;
  menu: ReactNode;
  cover: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      id="subject-identity"
      data-slot="subject-header"
      data-book-lead=""
      className="relative grid min-w-0 gap-y-6 max-lg:[reading-flow:grid-rows] lg:grid-cols-[clamp(12rem,24%,16rem)_minmax(0,1fr)] lg:gap-x-10 xl:gap-x-14"
    >
      <div
        data-slot="subject-identity"
        className={cn(
          'row-start-2 min-w-0 space-y-3 text-center lg:col-start-2 lg:row-start-1 lg:text-start',
          menu && 'lg:pe-14',
        )}
      >
        {identity}
        {menu && (
          <div
            data-slot="book-more-actions"
            className="contents [&_[data-slot=content-action-trigger]]:absolute [&_[data-slot=content-action-trigger]]:end-0 [&_[data-slot=content-action-trigger]]:top-0"
          >
            {menu}
          </div>
        )}
      </div>
      <div
        data-slot="book-cover-rail"
        className="contents lg:sticky lg:top-[calc(var(--shell-header-height,4rem)+1rem)] lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:grid lg:min-w-0 lg:items-start lg:gap-4 lg:self-start lg:has-[details[open]]:static"
      >
        <div
          data-slot="book-lead-cover"
          className="row-start-1 min-w-0 justify-self-center lg:row-auto lg:justify-self-stretch"
        >
          {cover}
        </div>
        <div
          data-slot="subject-primary-actions"
          className="row-start-3 flex min-w-0 flex-col gap-3 [reading-flow:flex-visual] lg:row-auto"
        >
          {actions}
        </div>
      </div>
      <div data-slot="book-reading-lead" className="row-start-4 min-w-0 space-y-7 lg:col-start-2 lg:row-start-2">
        {children}
      </div>
    </div>
  );
}

export function BookDetailsDisclosure({
  locale,
  href,
  children,
}: {
  locale: string;
  href: string | undefined;
  children?: ReactNode;
}) {
  const facts = useContext(OverviewContext)?.about?.facts;
  if (!href && !facts && !children) return null;
  const options = { locale: locale as never };
  return (
    <details data-slot="book-details-disclosure" className="group/book-details min-w-0">
      <NativeDisclosureSummary className="min-h-11 items-center gap-2.5 rounded-sm text-sm font-semibold no-underline hover:underline">
        <span data-disclosure-state="closed">{m.subject_book_details_more({}, options)}</span>
        <span data-disclosure-state="open">{m.subject_book_details_fewer({}, options)}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 motion-safe:transition-transform group-open/book-details:rotate-180"
        />
      </NativeDisclosureSummary>
      <div className="hidden min-w-0 space-y-5 pt-2 pb-1 group-open/book-details:block">
        {facts}
        {children}
        {href && (
          <a
            className="inline-flex ui-touch-target min-h-9 items-center gap-2 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            href={href}
          >
            {m.subject_details({}, options)}
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        )}
      </div>
    </details>
  );
}
