import type { ReactNode } from 'react';
import { platformRegistry } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { CoverList } from './cover-list';
import { statementItems } from './overview';
import { OverviewSection, useOverview } from './overview-section';
import type { PageDocument } from './render';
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

function authorCreditNode(content: readonly ReadingNode[]): string | undefined {
  for (const node of content) {
    if (node.type === 'Credits' && node.props.property === 'schema:author') return node.props.id;
    const slots = platformRegistry.components.find(({ type }) => type === node.type)?.slots ?? [];
    for (const slot of slots) {
      const children = node.props[slot] as ReadingNode[] | undefined;
      const author = children && authorCreditNode(children);
      if (author !== undefined) return author;
    }
  }
}

/** Rearrange only leaves already requested by the mounted composition. */
export function bookOverviewParts(document: PageDocument, edition: boolean) {
  return {
    authorNode: authorCreditNode(document.content),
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
        (node.type === 'OutgoingRelations' && node.props.property !== 'schema:exampleOfWork'),
    ),
  };
}

export function BookOverviewAuthor({ node }: { node: string }) {
  const state = useOverview(node);
  if (!state) return null;
  const { section, value } = state;
  const items = statementItems(section, 'schema:author', Number.POSITIVE_INFINITY, value)?.items;
  const author = items?.find((item) => !item.gated && !!item.label.text);
  if (!author) return null;
  const title = m.subject_about_author({}, { locale: value.locale as never });
  return (
    <OverviewSection id={node} data-slot="book-about-author" headingId={`${node}-title`} title={title}>
      <CoverList items={[author]} value={value} label={title} preview />
    </OverviewSection>
  );
}

export function BookOverviewLead({
  identity,
  cover,
  actions,
  children,
}: {
  identity: ReactNode;
  cover: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      id="subject-identity"
      data-slot="subject-header"
      data-book-lead=""
      className="grid min-w-0 gap-y-6 lg:grid-cols-[clamp(12rem,24%,16rem)_minmax(0,1fr)] lg:gap-x-10 xl:gap-x-14"
    >
      <div data-slot="subject-identity" className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-1">
        {identity}
      </div>
      <div
        data-slot="book-cover-rail"
        className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-4 lg:sticky lg:top-[calc(var(--shell-header-height,4rem)+1rem)] lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:grid-cols-1 lg:self-start"
      >
        <div className="min-w-0">{cover}</div>
        <div data-slot="subject-primary-actions" className="flex min-w-0 flex-col items-start gap-3">
          {actions}
        </div>
      </div>
      <div data-slot="book-reading-lead" className="min-w-0 space-y-7 lg:col-start-2 lg:row-start-2">
        {children}
      </div>
    </div>
  );
}
