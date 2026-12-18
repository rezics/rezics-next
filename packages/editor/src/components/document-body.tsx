import { createPortal } from 'react-dom';
import { renderToReactElement } from '@tiptap/static-renderer/pm/react';
import { type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import {
  createContext,
  createElement,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type CSSProperties,
} from 'react';
import { ConcealedSpoiler, DocumentSpoiler } from './document-spoiler.tsx';
import {
  documentExtensionOccurrence,
  readingExtensionContexts,
  type DocumentExtensionOccurrence,
  type DocumentExtensionRenderer,
} from './document-extension.ts';
import { Prose } from './prose.tsx';
import { documentReadingExtensions, documentReadingNode } from './document-extensions.ts';
import { safeDocumentUrl } from './document-url.ts';
import { safeAlignment, safeHeadingLevel } from './document-style.ts';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import {
  DocumentImageView,
  DocumentMediaView,
  documentImageOccurrence,
  documentMediaOccurrence,
  imageOccurrenceKey,
  type DocumentImageRenderer,
  type DocumentMediaRenderer,
} from './document-media.tsx';

export { safeDocumentUrl } from './document-url.ts';

const rel = 'noopener noreferrer nofollow ugc';

type AuthoredBlockAttributes = {
  'data-block-id'?: string;
  lang?: string;
  dir?: string;
  style?: CSSProperties;
};

/** Project only the document's common block fields onto rendered output. */
function authoredBlockAttributes(node: DocumentNode): AuthoredBlockAttributes {
  const type: unknown = node.type;
  const name = typeof type === 'string' ? type : (type as { name?: string } | null)?.name;
  const attrs = node.attrs as { id?: string | null; lang?: string | null; dir?: string | null } | undefined;
  return {
    ...(attrs?.id == null ? {} : { 'data-block-id': attrs.id }),
    ...(attrs?.lang == null ? {} : { lang: attrs.lang }),
    ...(attrs?.dir == null ? {} : { dir: attrs.dir }),
    ...(['paragraph', 'heading'].includes(name ?? '') && safeAlignment(node.attrs?.textAlign)
      ? { style: { textAlign: safeAlignment(node.attrs?.textAlign) } }
      : ['tableCell', 'tableHeader'].includes(name ?? '') && safeAlignment(node.attrs?.align)
        ? { style: { textAlign: safeAlignment(node.attrs?.align) } }
        : {}),
  };
}

/** Keep default semantic roots intact; caller-owned replacements get an anchor wrapper. */
function authoredCallbackBlock(node: DocumentNode, defaultContent: ReactNode, content: ReactNode): ReactNode {
  return content === defaultContent ? content : <div {...authoredBlockAttributes(node)}>{content}</div>;
}

function semanticSnapshotJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(semanticSnapshotJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${semanticSnapshotJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export const documentBodyLabels = {
  revealSpoiler: 'Reveal spoiler',
  goToFootnote: 'Go to footnote',
  footnote: 'Footnote',
  footnotes: 'Footnotes',
  taskStatus: 'Task status',
  embeddedComponent: 'Embedded component',
  imageUnavailable: 'Image unavailable',
  mediaUnavailable: 'Media unavailable',
  revealImage: 'Reveal image',
} as const;

export type DocumentBodyLabels = {
  readonly revealSpoiler: string;
  readonly goToFootnote?: string;
  readonly footnote?: string;
  readonly footnotes?: string;
  readonly taskStatus?: string;
  readonly embeddedComponent?: string;
  readonly imageUnavailable?: string;
  readonly mediaUnavailable?: string;
  readonly revealImage?: string;
};

export type DocumentMentions = Readonly<Record<string, { handle: string }>>;

type DocumentRenderValue = {
  labels: DocumentBodyLabels;
  revealed: ReadonlySet<number>;
  footnoteTargets: ReadonlyMap<string, string>;
  discloseReference?: (label: string) => void;
  followFootnote?: (reference: HTMLAnchorElement, label: string) => void;
  reveal: (index: number) => void;
  spoilerIndex: (node: object) => number;
};

const DocumentRenderContext = createContext<DocumentRenderValue | null>(null);

/** Index definitions and visible references once; footnote bodies are rendered only on disclosure. */
function indexDocumentFootnotes(document: DocumentSnapshot) {
  const definitions = new Map<string, { document: DocumentSnapshot; definition: DocumentNode }>();
  const references = new Map<string, boolean>();
  const visit = (node: DocumentNode) => {
    if (node.type === 'footnoteReference') {
      const label = String(node.attrs?.label);
      if (!references.get(label)) references.set(label, !node.marks?.some((mark) => mark.type === 'spoiler'));
      return;
    }
    for (const child of node.content ?? []) visit(child);
  };
  for (const node of document.doc.content ?? []) {
    if (node.type === 'footnoteDefinition') {
      const label = String(node.attrs?.label);
      definitions.set(label, {
        definition: node,
        document: {
          version: document.version,
          profile: document.profile,
          doc: { type: 'doc', content: node.content ?? [] },
        },
      });
    } else visit(node);
  }
  return new Map(
    [...definitions].flatMap(([label, value]) =>
      references.has(label) ? [[label, { ...value, concealed: !references.get(label) }] as const] : [],
    ),
  );
}

/** Stable mark component; visit-scoped revealed indices restore after a parent re-render remounts. */
function SpoilerMark({ children, node }: { children?: ReactNode; node: object }) {
  const render = useContext(DocumentRenderContext);
  if (!render) return <DocumentSpoiler>{children}</DocumentSpoiler>;
  const index = render.spoilerIndex(node);
  return (
    <DocumentSpoiler
      label={render.labels.revealSpoiler}
      initialRevealed={render.revealed.has(index)}
      onReveal={() => render.reveal(index)}
    >
      {children}
    </DocumentSpoiler>
  );
}

/** Local references navigate to one shared disclosure per supplied definition. */
function FootnoteReference({
  node,
  referenceId,
}: {
  node: { attrs?: Record<string, unknown> };
  referenceId: string | undefined;
}) {
  const render = useContext(DocumentRenderContext);
  const label = String(node.attrs?.label ?? '');
  const target = render?.footnoteTargets.get(label);
  const concealed = useContext(ConcealedSpoiler);
  useLayoutEffect(() => {
    if (target && !concealed) render?.discloseReference?.(label);
  }, [render, target, concealed, label]);
  if (concealed) return <sup aria-hidden="true">{label}</sup>;
  if (!render || !target) return <>[{label}]</>;
  return (
    <a
      id={render.followFootnote ? referenceId : undefined}
      href={`#${target}`}
      aria-label={`${render.labels.goToFootnote ?? 'Go to footnote'} ${label}`}
      onClick={(event) => {
        if (
          !render.followFootnote ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        render.followFootnote(event.currentTarget, label);
      }}
    >
      <sup>{label}</sup>
    </a>
  );
}

/** Optional local reading anchors; no URLs, labels or document mutation. */
export type DocumentHeadingAttributes = {
  id: string;
  tabIndex: -1;
  ref: Ref<HTMLHeadingElement>;
};

/** Optional local source targets for admitted link occurrences. */
export type DocumentLinkAttributes = {
  id?: string;
  ref?: Ref<HTMLAnchorElement>;
};

type FootnoteNavigation = {
  /** Optional reader-owned destination for this document's complete footnote list. */
  container?: HTMLElement | null;
  follow: (reference: HTMLAnchorElement, summary: HTMLElement) => boolean;
  returnToReference: (summary: HTMLElement) => void;
  returnLabel: string;
};

function ExtensionContent({
  render,
  occurrence,
  unavailable,
}: {
  render: DocumentExtensionRenderer;
  occurrence: DocumentExtensionOccurrence;
  unavailable: string;
}) {
  const concealed = useContext(ConcealedSpoiler);
  const fallback = occurrence.fallback || unavailable;
  return concealed ? fallback : (render(occurrence) ?? fallback);
}

export type DocumentBodyProps = {
  document: DocumentSnapshot;
  className?: string;
  labels?: Partial<DocumentBodyLabels>;
  mentions?: DocumentMentions;
  locale?: string;
  /** Existing admitted node identity, independent of render attempts or heading text. */
  headingAttributes?: (nodeId: string) => DocumentHeadingAttributes | undefined;
  /** Optional occurrence-indexed attributes; omitted consumers keep their ordinary anchor markup. */
  linkAttributes?: (occurrence: number) => DocumentLinkAttributes | undefined;
  /** Mention node ordinals, including unresolved and concealed occurrences. */
  mentionAttributes?: (occurrence: number) => DocumentLinkAttributes | undefined;
  /** Spoiler mark positions in document order, from the renderer's live disclosure authority. */
  onDisclosureChange?: (revealed: ReadonlySet<number>) => void;
  /** Reader-owned key for retiring disclosure state when an equal snapshot changes source or revision. */
  visitKey?: string;
  /** Optional local movement within one currently admitted reading. */
  footnoteNavigation?: FootnoteNavigation;
  /** A reader without current native derivative summaries must render explicit unavailability, never guess a URL. */
  renderImage?: DocumentImageRenderer;
  renderMedia?: DocumentMediaRenderer;
  renderExtension?: DocumentExtensionRenderer;
  /** Optional published-reader ports. Occurrence is zero-based among authored nodes of the same type. */
  renderCodeBlock?: (
    node: DocumentNode,
    children: ReactNode,
    defaultContent: ReactNode,
    occurrence: number,
  ) => ReactNode;
  renderTable?: (node: DocumentNode, children: ReactNode, defaultContent: ReactNode, occurrence: number) => ReactNode;
};

/** Render a document snapshot without creating an editor or requiring a browser DOM. */
export function DocumentBody({
  document,
  className,
  labels,
  mentions,
  locale = 'en',
  visitKey,
  footnoteNavigation,
  renderImage,
  renderMedia,
  renderExtension,
  renderCodeBlock,
  renderTable,
  headingAttributes,
  linkAttributes,
  mentionAttributes,
  onDisclosureChange,
}: DocumentBodyProps) {
  // Published readers admit immutable snapshots; ordinary consumers retain semantic replacement detection.
  const anchored = !!headingAttributes;
  const cachedSemantic = useMemo(() => (anchored ? semanticSnapshotJson(document) : null), [document, anchored]);
  const semanticSnapshot = cachedSemantic ?? semanticSnapshotJson(document);
  const footnotes = useMemo(() => indexDocumentFootnotes(document), [document]);
  const readerId = useId();
  const footnoteTargets = useMemo(
    () =>
      new Map([...footnotes.keys()].map((label, index) => [label, `document-footnote-${readerId}-${index}`] as const)),
    [footnotes, readerId],
  );
  const [visit, setVisit] = useState(() => ({ semanticSnapshot, visitKey, id: 0 }));
  const [, setFootnoteRevision] = useState(false);
  const [disclosed, setDisclosed] = useState<{ visit: number; labels: Set<string> }>();
  const [footnoteReturn, setFootnoteReturn] = useState<{ visitId: number; label: string } | null>(null);
  const pendingFootnoteReturn = useRef<{ visitId: number; target: string; ownerDocument: Document } | null>(null);
  const concealment = useRef({ id: 0, revealed: new Set<number>(), revealedFootnotes: new Set<string>() });
  useLayoutEffect(() => {
    const pending = pendingFootnoteReturn.current;
    if (!pending || footnoteReturn) return;
    pendingFootnoteReturn.current = null;
    if (pending.visitId !== visit.id || pending.visitId !== concealment.current.id) return;
    const summary = pending.ownerDocument.getElementById(pending.target);
    if (summary) footnoteNavigation?.returnToReference(summary);
  }, [footnoteNavigation, footnoteReturn, visit.id]);
  if (visit.semanticSnapshot !== semanticSnapshot || visit.visitKey !== visitKey) {
    // Restart this render before its children commit so replacement text cannot paint revealed.
    const id = visit.id + 1;
    concealment.current = { id, revealed: new Set(), revealedFootnotes: new Set() };
    setVisit({ semanticSnapshot, visitKey, id });
    return null;
  }
  if (concealment.current.id !== visit.id) {
    concealment.current = { id: visit.id, revealed: new Set(), revealedFootnotes: new Set() };
  }

  const visitId = visit.id;
  const reveal = (index: number) => {
    if (concealment.current.id !== visitId) return;
    concealment.current.revealed.add(index);
    onDisclosureChange?.(new Set(concealment.current.revealed));
  };
  const toggleFootnote = (label: string, expanded: boolean) => {
    if (concealment.current.id !== visitId) return;
    const currentlyExpanded = concealment.current.revealedFootnotes.has(label);
    if (currentlyExpanded === expanded) return;
    if (expanded) concealment.current.revealedFootnotes.add(label);
    else concealment.current.revealedFootnotes.delete(label);
    setFootnoteRevision((revision) => !revision);
  };
  const followFootnote = (reference: HTMLAnchorElement, label: string) => {
    const target = footnoteTargets.get(label);
    const summary = target && reference.ownerDocument.getElementById(target);
    if (
      concealment.current.id === visitId &&
      summary &&
      (footnoteNavigation?.container ?? reference.closest('[data-slot="document-body"]'))?.contains(summary) &&
      footnoteNavigation?.follow(reference, summary)
    ) {
      if (footnoteNavigation?.container) toggleFootnote(label, true);
      setFootnoteReturn({ visitId, label });
    }
  };
  // A detached notes list must not offer a note whose only references are still under a spoiler.
  const detached = footnoteNavigation && 'container' in footnoteNavigation;
  const discloseReference = (label: string) => {
    if (!footnotes.get(label)?.concealed || (disclosed?.visit === visitId && disclosed.labels.has(label))) return;
    setDisclosed((previous) => {
      const labels = new Set(previous?.visit === visitId ? previous.labels : []);
      return { visit: visitId, labels: labels.add(label) };
    });
  };
  let spoilerIndex = 0;
  const spoilerPositions = new WeakMap<object, number>();
  const resolved = { ...documentBodyLabels, ...labels };
  const renderValue: DocumentRenderValue = {
    labels: resolved,
    revealed: concealment.current.revealed,
    footnoteTargets,
    ...(footnoteNavigation ? { followFootnote } : {}),
    ...(detached ? { discloseReference } : {}),
    reveal,
    spoilerIndex: (node) => {
      const known = spoilerPositions.get(node);
      if (known !== undefined) return known;
      const index = spoilerIndex++;
      spoilerPositions.set(node, index);
      return index;
    },
  };
  let linkOccurrence = 0;
  let mentionOccurrence = 0;
  const codeBlockOccurrences = new WeakMap<object, number>();
  const tableOccurrences = new WeakMap<object, number>();
  let codeBlockOccurrence = 0;
  let tableOccurrence = 0;
  const visibleBlocks = (document.doc.content ?? []).filter((node) => node.type !== 'footnoteDefinition');
  const hasVisibleBlocks = visibleBlocks.length > 0;
  const readingNode = documentReadingNode(hasVisibleBlocks ? visibleBlocks : [{ type: 'paragraph' }]);
  const contexts = renderExtension ? readingExtensionContexts(readingNode) : undefined;
  const extension = (node: typeof readingNode) =>
    renderExtension ? (
      <ExtensionContent
        key={visitId}
        render={renderExtension}
        occurrence={documentExtensionOccurrence(node, contexts?.get(node) ?? 'text')}
        unavailable={resolved.embeddedComponent}
      />
    ) : (
      node.attrs.fallback || resolved.embeddedComponent
    );
  const renderedContent = renderToReactElement({
    extensions: documentReadingExtensions,
    content: readingNode,
    options: {
      nodeMapping: {
        // Without the optional port, the installed extension retains its exact default markup.
        ...(headingAttributes
          ? {
              heading: ({ node, children }: any) => {
                const attributes = headingAttributes(node.attrs.id ?? '');
                return createElement(
                  `h${safeHeadingLevel(node.attrs.level)}`,
                  {
                    ...authoredBlockAttributes(node),
                    ...attributes,
                  },
                  children,
                );
              },
            }
          : {}),
        mention: ({ node }: any) => {
          const occurrence = mentionOccurrence++;
          const account = Object.hasOwn(mentions ?? {}, node.attrs?.accountId)
            ? mentions?.[node.attrs.accountId]
            : undefined;
          return account ? (
            <a
              href={`/${encodeURIComponent(locale)}/@${encodeURIComponent(account.handle)}`}
              {...mentionAttributes?.(occurrence)}
            >
              @{account.handle}
            </a>
          ) : (
            <>@</>
          );
        },
        footnoteReference: ({ node, parent }) => {
          // An immutable block and inline position identify a reference even when rendering replaces its anchor.
          let referenceId: string | undefined;
          const blockId = parent?.attrs.id;
          if (footnoteNavigation && typeof blockId === 'string' && blockId) {
            parent?.forEach((child, _offset, index) => {
              if (child === node) referenceId = `${readerId}-footnote-reference-${blockId}-${index}`;
            });
          }
          return <FootnoteReference node={node} referenceId={referenceId} />;
        },
        horizontalRule: ({ node }: any) => <hr {...authoredBlockAttributes(node)} />,
        image: ({ node }: any) => {
          const image = documentImageOccurrence(node);
          return (
            <div {...authoredBlockAttributes(node)}>
              <DocumentImageView
                key={`${visitId}:${imageOccurrenceKey(image)}`}
                image={image}
                {...(renderImage ? { renderImage } : {})}
                unavailable={resolved.imageUnavailable}
                reveal={resolved.revealImage}
              />
            </div>
          );
        },
        media: ({ node }: any) => (
          <div {...authoredBlockAttributes(node)}>
            <DocumentMediaView
              media={documentMediaOccurrence(node)}
              {...(renderMedia ? { renderMedia } : {})}
              unavailable={resolved.mediaUnavailable}
            />
          </div>
        ),
        taskItem: ({ node, children }: any) => (
          <li {...authoredBlockAttributes(node)}>
            <NativeCheckbox checked={node.attrs?.checked ?? false} disabled aria-label={resolved.taskStatus} />
            {children}
          </li>
        ),
        codeBlock: ({ node, children }: any) => {
          let occurrence = codeBlockOccurrences.get(node);
          if (occurrence === undefined) {
            occurrence = codeBlockOccurrence++;
            codeBlockOccurrences.set(node, occurrence);
          }
          const defaultContent = (
            <pre {...authoredBlockAttributes(node)}>
              <code
                data-language={node.attrs?.language ?? undefined}
                data-document-code-language={
                  node.attrs?.language == null ? undefined : JSON.stringify(node.attrs.language)
                }
              >
                {children}
              </code>
            </pre>
          );
          return renderCodeBlock
            ? authoredCallbackBlock(node, defaultContent, renderCodeBlock(node, children, defaultContent, occurrence))
            : defaultContent;
        },
        table: ({ node, children }: any) => {
          let occurrence = tableOccurrences.get(node);
          if (occurrence === undefined) {
            occurrence = tableOccurrence++;
            tableOccurrences.set(node, occurrence);
          }
          const caption = typeof node.attrs?.caption === 'string' ? node.attrs.caption : undefined;
          const defaultContent = (
            <div className="document-table-scroll" {...authoredBlockAttributes(node)}>
              <table>
                {caption !== undefined ? <caption>{caption}</caption> : null}
                <tbody>{children}</tbody>
              </table>
            </div>
          );
          return renderTable
            ? authoredCallbackBlock(node, defaultContent, renderTable(node, children, defaultContent, occurrence))
            : defaultContent;
        },
        tableHeader: ({ node, children }: any) => (
          <th
            scope="col"
            colSpan={positiveCellSpan(node.attrs?.colspan)}
            rowSpan={positiveCellSpan(node.attrs?.rowspan)}
            {...authoredBlockAttributes(node)}
          >
            {children}
          </th>
        ),
        extensionBlock: ({ node }: any) => (
          <div data-document-component={node.attrs?.definition} {...authoredBlockAttributes(node)}>
            {extension(node)}
          </div>
        ),
        extensionInline: ({ node }: any) => (
          <span data-document-component={node.attrs?.definition} {...authoredBlockAttributes(node)}>
            {extension(node)}
          </span>
        ),
      },
      markMapping: {
        link: ({ mark, children, node }: any) => {
          if (node.type.name === 'footnoteReference') return <>{children}</>;
          const occurrence = linkOccurrence++;
          if (node.type.name === 'mention' || (renderExtension && node.type.name === 'extensionInline'))
            return <>{children}</>;
          const href = safeDocumentUrl(mark.attrs?.href);
          return href ? (
            <a
              href={href}
              rel={rel}
              title={typeof mark.attrs?.title === 'string' ? mark.attrs.title : undefined}
              {...linkAttributes?.(occurrence)}
            >
              {children}
            </a>
          ) : (
            <>{children}</>
          );
        },
        spoiler: SpoilerMark,
      },
    },
  });
  const content = hasVisibleBlocks ? renderedContent : null;
  const listed = [...footnotes].filter(
    ([label, note]) => !detached || !note.concealed || (disclosed?.visit === visitId && disclosed.labels.has(label)),
  );
  const notes = listed.length ? (
    <section
      className="mt-4 border-t pt-3"
      data-slot="document-footnotes"
      aria-label={resolved.footnotes ?? 'Footnotes'}
    >
      <ol className="list-decimal space-y-2 pl-5">
        {listed.map(([label, footnote]) => {
          const target = footnoteTargets.get(label)!;
          const expanded = concealment.current.revealedFootnotes.has(label);
          return (
            <li key={label}>
              <details open={expanded} onToggle={(event) => toggleFootnote(label, event.currentTarget.open)}>
                <summary
                  id={target}
                  className="cursor-pointer list-none underline underline-offset-4 [&::-webkit-details-marker]:hidden"
                >
                  {resolved.footnote ?? 'Footnote'} {label}
                </summary>
                {expanded ? (
                  <div className="mt-2" {...authoredBlockAttributes(footnote.definition)}>
                    <DocumentBody
                      document={footnote.document}
                      {...(labels ? { labels } : {})}
                      {...(mentions ? { mentions } : {})}
                      locale={locale}
                      visitKey={JSON.stringify([visitId, visitKey, 'footnote', label])}
                      {...(renderImage ? { renderImage } : {})}
                      {...(renderMedia ? { renderMedia } : {})}
                      {...(renderExtension ? { renderExtension } : {})}
                      {...(renderCodeBlock ? { renderCodeBlock } : {})}
                      {...(renderTable ? { renderTable } : {})}
                    />
                  </div>
                ) : null}
              </details>
              {footnoteNavigation && footnoteReturn?.visitId === visitId && footnoteReturn.label === label ? (
                <button
                  type="button"
                  className="mt-2 min-h-8 text-sm font-medium underline underline-offset-4"
                  onClick={(event) => {
                    if (concealment.current.id !== visitId) return;
                    pendingFootnoteReturn.current = {
                      visitId,
                      target,
                      ownerDocument: event.currentTarget.ownerDocument,
                    };
                    setFootnoteReturn(null);
                  }}
                >
                  {footnoteNavigation.returnLabel}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  ) : null;
  return (
    <DocumentRenderContext.Provider value={renderValue}>
      <Prose className={className} data-slot="document-body">
        {content}
        {notes && footnoteNavigation?.container ? createPortal(notes, footnoteNavigation.container) : notes}
      </Prose>
    </DocumentRenderContext.Provider>
  );
}

function positiveCellSpan(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}
