import {
  useContext,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { cn } from '@rezics/ui/utils';
import { BookReadActionContext } from '../../books/reader/book-read-action-context';
import { MetaLine } from '@rezics/ui/meta-line';
import { ResourceDetails } from '../../resource-details';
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
  if (!parts.length && !published) return null;
  return (
    <div data-slot="book-publication" className="space-y-1 text-sm leading-relaxed text-muted-foreground">
      {parts.length > 0 && (
        <p>
          <MetaLine items={parts} />
        </p>
      )}
      {published && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span>{edition ? m.book_overview_published({}, o) : m.book_overview_first_published({}, o)}</span>
          {published}
        </p>
      )}
    </div>
  );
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
      className="relative grid min-w-0 grid-cols-[clamp(5.5rem,25%,8rem)_minmax(0,1fr)] items-start gap-4 lg:grid-cols-[clamp(12rem,23%,15rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-1 xl:gap-x-12"
    >
      <div
        data-slot="subject-identity"
        className={cn(
          'col-start-2 row-start-1 flex min-w-0 flex-col items-start gap-1.5 text-start',
          menu && '[&_h1]:pe-9',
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
        <div data-slot="book-lead-cover" className="col-start-1 row-start-1 min-w-0 lg:row-auto">
          {cover}
        </div>
        <div
          data-slot="subject-primary-actions"
          className="col-span-full row-start-2 flex min-w-0 flex-col gap-2.5 [reading-flow:flex-visual] sm:max-lg:grid sm:max-lg:grid-cols-2 sm:max-lg:[&>*:last-child]:col-span-full lg:row-auto lg:gap-3"
        >
          {actions}
        </div>
      </div>
      <div
        data-slot="book-reading-lead"
        className="col-span-full row-start-3 min-w-0 space-y-3 lg:col-start-2 lg:row-start-2 lg:col-end-3"
      >
        {children}
      </div>
    </div>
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
