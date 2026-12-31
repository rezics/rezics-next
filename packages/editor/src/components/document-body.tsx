import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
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
  type MouseEventHandler,
  type ReactNode,
  type Ref,
  type CSSProperties,
} from 'react';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import type { DocumentReadingInput } from '../reader-input.ts';
import { DocumentSpoiler } from './document-spoiler.tsx';
import {
  documentExtensionOccurrence,
  readingExtensionContexts,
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
  DocumentVideoView,
  documentVideoOccurrence,
  type DocumentVideoRenderer,
  documentImageOccurrence,
  documentMediaOccurrence,
  imageOccurrenceKey,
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
function authoredBlockAttributes(node: {
  type: unknown;
  attrs?: Readonly<Record<string, unknown>>;
}): AuthoredBlockAttributes {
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
  hideSpoiler: 'Hide spoiler',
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
  readonly hideSpoiler?: string;
  readonly goToFootnote?: string;
  readonly footnote?: string;
  readonly footnotes?: string;
  readonly taskStatus?: string;
  readonly embeddedComponent?: string;
  readonly imageUnavailable?: string;
  readonly mediaUnavailable?: string;
  readonly revealImage?: string;
};

type DocumentRenderValue = {
  labels: DocumentBodyLabels;
  allowRehide: boolean;
  revealed: ReadonlySet<number>;
  footnoteTargets: ReadonlyMap<string, string>;
  followFootnote?: (reference: HTMLAnchorElement, label: string, position: number | undefined) => void;
  disclose: (index: number, revealed: boolean, count: number) => void;
  spoilerPositions: WeakMap<object, number>;
  focus: number | undefined;
};

const DocumentRenderContext = createContext<DocumentRenderValue | null>(null);
const JoinedSpoilerText = createContext(false);

function newDisclosureVisit(id: number) {
  return {
    id,
    focus: undefined as number | undefined,
    revealed: new Set<number>(),
    revealedFootnotes: new Set<string>(),
  };
}

/** Index before mounting. Deferred rich children cannot shift later link, mention or disclosure positions. */
function indexReading(document: DocumentSnapshot) {
  const blocks = (document.doc.content ?? []).filter((node) => node.type !== 'footnoteDefinition');
  const readingNode = documentReadingNode(blocks.length ? blocks : [{ type: 'paragraph' }]);
  const spoilerPositions = new WeakMap<object, number>();
  const links = new WeakMap<object, number>();
  const mentions = new WeakMap<object, number>();
  const references = new Map<string, (number | undefined)[]>();
  const notesBySpoiler = new Map<number, string>();
  let spoiler = 0;
  let link = 0;
  let mention = 0;
  readingNode.descendants((node) => {
    if (node.marks.some((mark) => mark.type.name === 'spoiler')) spoilerPositions.set(node, spoiler++);
    if (node.marks.some((mark) => mark.type.name === 'link')) links.set(node, link++);
    if (node.type.name === 'mention') mentions.set(node, mention++);
    if (node.type.name !== 'footnoteReference') return;
    const label = String(node.attrs.label);
    const position = spoilerPositions.get(node);
    const positions = references.get(label) ?? [];
    positions.push(position);
    references.set(label, positions);
    if (position !== undefined) notesBySpoiler.set(position, label);
  });
  const footnotes = new Map<
    string,
    {
      document: DocumentSnapshot;
      definition: DocumentNode;
      positions: readonly (number | undefined)[];
    }
  >();
  for (const definition of document.doc.content ?? []) {
    if (definition.type !== 'footnoteDefinition') continue;
    const label = String(definition.attrs?.label);
    const positions = references.get(label);
    if (!positions) continue;
    footnotes.set(label, {
      definition,
      positions,
      document: {
        version: document.version,
        profile: document.profile,
        doc: { type: 'doc', content: definition.content ?? [] },
      },
    });
  }
  return {
    readingNode,
    hasVisibleBlocks: blocks.length > 0,
    spoilerPositions,
    links,
    mentions,
    footnotes,
    notesBySpoiler,
  };
}

type ReadingNode = ReturnType<typeof documentReadingNode>;

/** Formatting and links split one authored phrase into adjacent text leaves. Keep atoms independent. */
function joinSpoilerText(parent: ReadingNode, children: ReactNode, positions: WeakMap<object, number>) {
  const nodes = parent.content.content;
  if (!Array.isArray(children) || children.length !== nodes.length) return children;
  const marked = (node: ReadingNode | undefined) => node?.isText && positions.has(node);
  let joined: ReactNode[] | undefined;
  let previous = 0;
  for (let start = 0; start < nodes.length; start++) {
    if (!marked(nodes[start]) || !marked(nodes[start + 1])) continue;
    let end = start + 2;
    while (marked(nodes[end])) end++;
    joined ??= [];
    for (let index = previous; index < start; index++) joined.push(children[index]);
    joined.push(
      <SpoilerMark key={`passage-${start}`} node={nodes[start]!} count={end - start}>
        <JoinedSpoilerText.Provider value>{children.slice(start, end)}</JoinedSpoilerText.Provider>
      </SpoilerMark>,
    );
    previous = end;
    start = end - 1;
  }
  return joined ? joined.concat(children.slice(previous)) : children;
}

/** Stable mark component; visit-scoped revealed indices restore after a parent re-render remounts. */
function SpoilerMark({ children, node, count = 1 }: { children?: ReactNode; node: ReadingNode; count?: number }) {
  const render = useContext(DocumentRenderContext);
  const joined = useContext(JoinedSpoilerText);
  if (joined && node.isText) return children;
  if (!render) return <DocumentSpoiler>{children}</DocumentSpoiler>;
  const index = render.spoilerPositions.get(node)!;
  return (
    <DocumentSpoiler
      label={render.labels.revealSpoiler}
      hideLabel={render.labels.hideSpoiler ?? documentBodyLabels.hideSpoiler}
      allowRehide={render.allowRehide}
      initialRevealed={render.revealed.has(index)}
      restoreFocus={render.focus === index}
      onReveal={() => render.disclose(index, true, count)}
      onHide={() => render.disclose(index, false, count)}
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
        render.followFootnote(event.currentTarget, label, render.spoilerPositions.get(node));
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
  className?: string;
  'aria-label'?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

type FootnoteNavigation = {
  /** Optional reader-owned destination for this document's complete footnote list. */
  container?: HTMLElement | null;
  follow: (reference: HTMLAnchorElement, summary: HTMLElement) => boolean;
  returnToReference: (summary: HTMLElement) => void;
  returnLabel: string;
};

export type DocumentBodyProps = DocumentReadingInput<ReactNode> & {
  className?: string;
  labels?: Partial<DocumentBodyLabels>;
  /** Offer a hide button after revealed inline spoilers, including those in footnotes. */
  allowRehide?: boolean;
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
  renderMedia?: DocumentMediaRenderer;
  renderVideo?: DocumentVideoRenderer;
  renderExtension?: DocumentExtensionRenderer;
  /** Inline reader controls after the text of an identified paragraph or heading. */
  renderTextBlockEnd?: (blockId: string) => ReactNode;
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
  allowRehide = false,
  mentions,
  locale = 'en',
  visitKey,
  footnoteNavigation,
  renderImage,
  renderMedia,
  renderVideo,
  renderExtension,
  renderTextBlockEnd,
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
  const scope = useContext(ReadingDisclosureScope);
  const {
    readingNode,
    hasVisibleBlocks,
    spoilerPositions,
    links,
    mentions: mentionPositions,
    footnotes,
    notesBySpoiler,
  } = useMemo(() => indexReading(document), [document, semanticSnapshot]);
  const readerId = useId();
  const footnoteTargets = useMemo(
    () =>
      new Map([...footnotes.keys()].map((label, index) => [label, `document-footnote-${readerId}-${index}`] as const)),
    [footnotes, readerId],
  );
  const [visit, setVisit] = useState(() => ({ semanticSnapshot, visitKey, scope, id: 0 }));
  const [, setFootnoteRevision] = useState(0);
  const [footnoteReturn, setFootnoteReturn] = useState<{
    visitId: number;
    label: string;
    position: number | undefined;
  } | null>(null);
  const pendingFootnoteReturn = useRef<{ visitId: number; target: string; ownerDocument: Document } | null>(null);
  const concealment = useRef(newDisclosureVisit(0));
  useLayoutEffect(() => {
    const pending = pendingFootnoteReturn.current;
    if (!pending || footnoteReturn) return;
    pendingFootnoteReturn.current = null;
    if (pending.visitId !== visit.id || pending.visitId !== concealment.current.id) return;
    const summary = pending.ownerDocument.getElementById(pending.target);
    if (summary) footnoteNavigation?.returnToReference(summary);
  }, [footnoteNavigation, footnoteReturn, visit.id]);
  if (visit.semanticSnapshot !== semanticSnapshot || visit.visitKey !== visitKey || visit.scope !== scope) {
    // Restart this render before its children commit so replacement text cannot paint revealed.
    const id = visit.id + 1;
    concealment.current = newDisclosureVisit(id);
    setVisit({ semanticSnapshot, visitKey, scope, id });
    return null;
  }
  if (concealment.current.id !== visit.id) {
    concealment.current = newDisclosureVisit(visit.id);
  }

  const visitId = visit.id;
  const visibleNote = (label: string) =>
    footnotes
      .get(label)
      ?.positions.some((position) => position === undefined || concealment.current.revealed.has(position));
  const disclose = (index: number, revealed: boolean, count: number) => {
    const current = concealment.current;
    if (current.id !== visitId || current.revealed.has(index) === revealed) return;
    current.focus = index;
    // Preserve source ordinals for the outline, links and other reading tools in one update.
    for (let position = index; position < index + count; position++) {
      if (revealed) current.revealed.add(position);
      else current.revealed.delete(position);
    }
    const label = notesBySpoiler.get(index);
    if (label !== undefined) {
      if (!visibleNote(label)) current.revealedFootnotes.delete(label);
      if (!revealed && footnoteReturn?.position === index) setFootnoteReturn(null);
      setFootnoteRevision((revision) => revision + 1);
    }
    onDisclosureChange?.(new Set(current.revealed));
  };
  const toggleFootnote = (label: string, expanded: boolean) => {
    if (concealment.current.id !== visitId || !visibleNote(label)) return;
    const currentlyExpanded = concealment.current.revealedFootnotes.has(label);
    if (currentlyExpanded === expanded) return;
    if (expanded) concealment.current.revealedFootnotes.add(label);
    else concealment.current.revealedFootnotes.delete(label);
    setFootnoteRevision((revision) => revision + 1);
  };
  const followFootnote = (reference: HTMLAnchorElement, label: string, position: number | undefined) => {
    const target = footnoteTargets.get(label);
    const summary = target && reference.ownerDocument.getElementById(target);
    if (
      concealment.current.id === visitId &&
      summary &&
      (footnoteNavigation?.container ?? reference.closest('[data-slot="document-body"]'))?.contains(summary) &&
      footnoteNavigation?.follow(reference, summary)
    ) {
      if (footnoteNavigation?.container) toggleFootnote(label, true);
      setFootnoteReturn({ visitId, label, position });
    }
  };
  const resolved = { ...documentBodyLabels, ...labels };
  const renderValue: DocumentRenderValue = {
    labels: resolved,
    allowRehide,
    revealed: concealment.current.revealed,
    footnoteTargets,
    ...(footnoteNavigation ? { followFootnote } : {}),
    disclose,
    spoilerPositions,
    focus: concealment.current.focus,
  };
  const codeBlockOccurrences = new WeakMap<object, number>();
  const tableOccurrences = new WeakMap<object, number>();
  let codeBlockOccurrence = 0;
  let tableOccurrence = 0;
  const contexts = renderExtension ? readingExtensionContexts(readingNode) : undefined;
  const extension = (node: typeof readingNode) =>
    renderExtension?.(documentExtensionOccurrence(node, contexts?.get(node) ?? 'text')) ??
    (node.attrs.fallback || resolved.embeddedComponent);
  const renderedContent = renderToReactElement({
    extensions: documentReadingExtensions,
    content: readingNode,
    options: {
      nodeMapping: {
        paragraph: ({ node, children }: any) => (
          <p {...authoredBlockAttributes(node)}>
            {joinSpoilerText(node, children, spoilerPositions)}
            {node.attrs.id && renderTextBlockEnd?.(node.attrs.id)}
          </p>
        ),
        heading: ({ node, children }: any) =>
          createElement(
            `h${safeHeadingLevel(node.attrs.level)}`,
            {
              ...authoredBlockAttributes(node),
              ...headingAttributes?.(node.attrs.id ?? ''),
            },
            joinSpoilerText(node, children, spoilerPositions),
            node.attrs.id && renderTextBlockEnd?.(node.attrs.id),
          ),
        mention: ({ node }: any) => {
          const occurrence = mentionPositions.get(node)!;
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
        video: ({ node }: { node: typeof readingNode }) => (
          <div {...authoredBlockAttributes(node)}>
            <DocumentVideoView
              key={visitId}
              video={documentVideoOccurrence(node)}
              {...(renderVideo ? { renderVideo } : {})}
              unavailable={resolved.mediaUnavailable}
              reveal={resolved.revealSpoiler}
            />
          </div>
        ),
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
          <li
            {...authoredBlockAttributes(node)}
            data-type="taskItem"
            data-checked={String(node.attrs?.checked === true)}
          >
            <NativeCheckbox
              checked={node.attrs?.checked === true}
              disabled
              aria-label={resolved.taskStatus}
              className="border-muted-foreground/70 disabled:cursor-default disabled:opacity-100"
            />
            <div>{children}</div>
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
          const occurrence = links.get(node)!;
          if (node.type.name === 'mention' || (renderExtension && node.type.name === 'extensionInline'))
            return <>{children}</>;
          // Ruby bases may contain their own link or spoiler button. Keep those controls independent.
          if (
            node.type.name === 'ruby' &&
            node.content.content.some((child: typeof readingNode) =>
              child.marks.some((mark) => mark.type.name === 'link' || mark.type.name === 'spoiler'),
            )
          )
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
  const listed = [...footnotes].filter(([label]) => visibleNote(label));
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
              <details
                open={expanded}
                onToggle={(event) => {
                  if (event.currentTarget.isConnected) toggleFootnote(label, event.currentTarget.open);
                }}
              >
                <NativeDisclosureSummary id={target} className="w-fit max-w-full py-1 text-sm font-medium">
                  {resolved.footnote ?? 'Footnote'} {label}
                </NativeDisclosureSummary>
                {expanded ? (
                  <div className="mt-2" {...authoredBlockAttributes(footnote.definition)}>
                    <DocumentBody
                      document={footnote.document}
                      allowRehide={allowRehide}
                      {...(labels ? { labels } : {})}
                      {...(mentions ? { mentions } : {})}
                      locale={locale}
                      visitKey={JSON.stringify([visitId, visitKey, 'footnote', label])}
                      {...(renderImage ? { renderImage } : {})}
                      {...(renderMedia ? { renderMedia } : {})}
                      {...(renderVideo ? { renderVideo } : {})}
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
    <DocumentRenderContext.Provider key={visitId} value={renderValue}>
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
