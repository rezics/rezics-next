import {
  useContext,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { BookReadActionContext } from '../../books/reader/book-read-action-context';
import { WorkPublication } from './work-publication';
import { ResourceDetails } from '../../resource-details';
import { m } from '../../paraglide/messages.js';
import { platformRegistry } from '@rezics/composition';
import type { PageDocument } from './render';
import { OverviewContext } from './overview-context';
import { RelationGroups } from './overview';
export { BookOverviewAuthor } from './book-overview-author';
import {
  projectReadingDocument,
  readingOverviewDocument,
  ReadingOverviewSections,
  ReadingDomainContext,
  SubjectDetailContext,
} from './reading-overview';

// Retain the installed Book consumer contract while all reading domains use the same presentation policy.
export {
  ReadingOverviewContext as BookOverviewContext,
  READING_REVIEW_PREVIEW_LIMIT as BOOK_REVIEW_PREVIEW_LIMIT,
  ReadingOverviewRoot as BookOverviewRoot,
} from './reading-overview';

// The same installed relation groups belong with the book, ahead of commentary and recommendations.
export function BookOverviewSections({ children }: { children?: ReactNode }) {
  const domain = useContext(ReadingDomainContext);
  const detail = useContext(SubjectDetailContext);
  const value = useContext(OverviewContext);
  const first = domain === 'book' && detail && value?.relationNodes[0];
  return (
    <ReadingOverviewSections>
      {first && <RelationGroups {...first.props} id={first.id} />}
      {children}
    </ReadingOverviewSections>
  );
}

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
      (node) => node.type === 'SubjectList' && editionProperties.has(String(node.props.property)),
    ),
    parentWork: bookReadingNodes(
      document,
      (node) =>
        node.type === 'OutgoingRelations' &&
        (edition ? node.props.property === 'schema:exampleOfWork' : node.props.property === 'rezics:sideStoryOf'),
    ),
    related: bookReadingNodes(
      document,
      (node) =>
        node.type === 'OutgoingRelations' &&
        node.props.property !== 'schema:exampleOfWork' &&
        (edition || node.props.property !== 'rezics:sideStoryOf') &&
        node.props.id !== similarNode,
    ),
  };
}

export function BookPublication({
  words,
  forms,
  published,
  edition,
  locale,
}: {
  words: string | undefined;
  forms: string[];
  published: ReactNode;
  edition: boolean;
  locale: string;
}) {
  const reading = useContext(BookReadActionContext);
  const o = { locale: locale as never };
  const formats = new Set(forms);
  if (reading) formats.add(m.book_contents_web({}, o));
  const parts = [...formats];
  if (words !== undefined) parts.unshift(m.book_overview_words({ count: words }, o));
  return (
    <WorkPublication
      parts={parts}
      published={published}
      dateLabel={edition ? m.book_overview_published({}, o) : m.book_overview_first_published({}, o)}
      slot="book-publication"
    />
  );
}

export function BookDetails({
  restoreCredit,
  locale,
  children,
  renderMenu,
}: {
  locale: string;
  children?: ReactNode;
  renderMenu?: ComponentProps<typeof ResourceDetails>['renderMenu'];
  restoreCredit: RefObject<((id: string) => boolean) | null>;
}) {
  const facts = useContext(OverviewContext)?.about?.facts;
  const fallbackTrigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const pendingCredit = useRef<string | null>(null);
  const [missingCredit, setMissingCredit] = useState(false);
  useImperativeHandle(
    restoreCredit,
    () => (id: string) => {
      if (!facts || open) return false;
      pendingCredit.current = id;
      setMissingCredit(false);
      setOpen(true);
      return true;
    },
    [facts, open],
  );
  if (!facts && !children) return renderMenu?.([], fallbackTrigger) ?? null;
  const options = { locale: locale as never };
  return (
    <ResourceDetails
      label={m.subject_details({}, options)}
      locale={locale}
      className="space-y-5"
      open={open}
      onOpenChange={(next) => {
        pendingCredit.current = null;
        setMissingCredit(false);
        setOpen(next);
      }}
      onOpenChangeComplete={(visible) => {
        const id = pendingCredit.current;
        if (!visible || !id) return;
        pendingCredit.current = null;
        const target = document.getElementById(id);
        if (target?.closest('[data-slot="edition-translator-credit"]')) target.focus();
        else setMissingCredit(true);
      }}
      {...(renderMenu ? { renderMenu } : {})}
    >
      {missingCredit && <p role="status">{m.literary_visit_currentness({}, options)}</p>}
      {facts}
      {children}
    </ResourceDetails>
  );
}
