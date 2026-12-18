import { PostImageSources } from './document-image-credit';
import { useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { DocumentBody, type DocumentMentions } from '../document-body';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { NativeDocumentImage } from './document-media';
import { documentImagesForPost, type ThreadDocumentMedia } from './document-media-read';
import type { ThreadPost } from './reads';
import { projectPostReading } from './post-reference-list';
import { PostReadingOutlineView } from './post-reading-outline-view';
import { PostReadingPosition } from './post-reading-position';
import { PostReferenceView } from './post-reference-view';
import { WideDocumentReading } from './wide-document-inspector';
import { PreviewImages } from '../editor/preview-images';
import { renderSubjectExtension, type BoardSource } from './subject-boards/reader';
import './post-reading.css';

type ReadingProps = Omit<ComponentProps<typeof DocumentBody>, 'footnoteNavigation'> & {
  /** A native document language/direction, independent of the interface locale. */
  documentLanguage?: string | null;
  documentDirection?: 'ltr' | 'rtl' | 'auto';
  /** A host with its own pinned reading-position controls can keep document tools in flow. */
  pinDocumentTools?: boolean;
  /** The supplied source/viewer/route visit; replacing it retires equal document bytes as well. */
  readerIdentity?: unknown;
  isReaderCurrent?: () => boolean;
  /** Distinguishes a current post visit from an immutable revision visit with equal content. */
  wideVisitKey?: string;
  /** A localized source name when multiple document previews share the page. */
  tableContextLabel?: string;
  /** The hosted chapter can return from a footnote to its exact reference. */
  returnFromFootnotes?: boolean;
};

/**
 * Keep the supplied document intact in the existing renderer. The grid gives prose a reading
 * measure while figures, tables and code can use the available width without moving in document order.
 * Unknown document language stays unknown; locale selects control labels and destinations only.
 */
export function PostReadingBody(props: ReadingProps) {
  const scope = useContext(ReadingDisclosureScope);
  const [visit, setVisit] = useState(() => ({
    document: props.document,
    scope,
    visitKey: props.visitKey,
    identity: props.readerIdentity,
    wideVisitKey: props.wideVisitKey,
    generation: 0,
    position: new PostReadingPosition(),
  }));
  if (
    visit.document !== props.document ||
    visit.scope !== scope ||
    visit.visitKey !== props.visitKey ||
    visit.identity !== props.readerIdentity ||
    visit.wideVisitKey !== props.wideVisitKey
  ) {
    visit.position.retire();
    setVisit({
      document: props.document,
      scope,
      visitKey: props.visitKey,
      identity: props.readerIdentity,
      wideVisitKey: props.wideVisitKey,
      generation: visit.generation + 1,
      position: new PostReadingPosition(),
    });
    return null;
  }
  visit.position.setGuard(props.isReaderCurrent);
  return <ReadingVisit key={visit.generation} {...props} position={visit.position} />;
}

function ReadingVisit({
  position,
  className,
  readerIdentity: _identity,
  isReaderCurrent: _current,
  wideVisitKey,
  tableContextLabel,
  documentLanguage,
  documentDirection,
  pinDocumentTools = true,
  returnFromFootnotes = false,
  locale = getLocale(),
  headingAttributes: callerAttributes,
  onDisclosureChange: callerDisclosure,
  ...props
}: ReadingProps & { position: PostReadingPosition }) {
  const namespace = `reading-${useId().replaceAll(':', '')}`;
  const focusBoundaryRef = useRef<HTMLDivElement | null>(null);
  const [disclosed, setDisclosed] = useState<ReadonlySet<number>>(() => new Set());
  const projection = useMemo(
    () => projectPostReading(props.document, disclosed, { mentions: props.mentions ?? {}, locale }),
    [props.document, props.mentions, disclosed, locale],
  );
  const outline = projection.outline;
  useLayoutEffect(() => position.connect(), [position]);
  const attributes = useMemo(() => {
    const bindings = new Map(
      outline.entries.map((entry) => [
        entry.nodeId,
        {
          id: `${namespace}-h-${entry.position}`,
          tabIndex: -1 as const,
          ref: (element: HTMLHeadingElement | null) => position.bind(entry.position, element),
        },
      ]),
    );
    return (nodeId: string) => bindings.get(nodeId) ?? callerAttributes?.(nodeId);
  }, [outline, namespace, position, callerAttributes]);
  const disclosure = useCallback(
    (revealed: ReadonlySet<number>) => {
      if (!position.isCurrent()) return;
      setDisclosed(revealed);
      callerDisclosure?.(revealed);
    },
    [position, callerDisclosure],
  );
  const linkAttributes = useCallback(
    (occurrence: number) => {
      if (!projection.references.byPosition.has(occurrence)) return undefined;
      const entry = projection.references.byPosition.get(occurrence)!;
      return {
        id: `${namespace}-r-${entry.ordinal}`,
        ref: (element: HTMLAnchorElement | null) => position.bindReference(occurrence, element),
      };
    },
    [namespace, position, projection.references.byPosition],
  );
  const mentionAttributes = useCallback((occurrence: number) => linkAttributes(-1 - occurrence), [linkAttributes]);
  const setRoot = useCallback(
    (element: HTMLDivElement | null) => {
      focusBoundaryRef.current = element;
      position.setRoot(element);
    },
    [position],
  );
  const isReadingCurrent = useCallback(() => position.isCurrent(), [position]);
  // Opening, dismissing and returning only render the controls; they never traverse the snapshot again.
  const body = useMemo(() => {
    const bodyProps = {
      ...props,
      locale,
      headingAttributes: attributes,
      linkAttributes,
      mentionAttributes,
      onDisclosureChange: disclosure,
      ...(returnFromFootnotes
        ? {
            footnoteNavigation: {
              follow: (reference: HTMLAnchorElement, summary: HTMLElement) =>
                position.followFootnote(reference, summary),
              returnToReference: (summary: HTMLElement) => position.returnFromFootnote(summary),
              returnLabel: m.post_references_return({}, { locale: locale as never }),
            },
          }
        : {}),
      className: `post-reading-document ${className ?? ''}`,
    };
    return wideVisitKey ? (
      <WideDocumentReading
        {...bodyProps}
        visitKey={`${wideVisitKey}:${namespace}`}
        tableContextLabel={tableContextLabel}
        disclosedSpoilers={disclosed}
        focusBoundaryRef={focusBoundaryRef}
        isReadingCurrent={isReadingCurrent}
      />
    ) : (
      <DocumentBody {...bodyProps} />
    );
  }, [
    props.document,
    props.mentions,
    props.labels,
    props.allowRehide,
    props.renderImage,
    props.renderCodeBlock,
    props.renderTable,
    props.renderExtension,
    props.visitKey,
    locale,
    attributes,
    linkAttributes,
    mentionAttributes,
    disclosure,
    className,
    wideVisitKey,
    tableContextLabel,
    namespace,
    disclosed,
    isReadingCurrent,
    position,
    returnFromFootnotes,
  ]);
  return (
    <div
      ref={setRoot}
      data-slot="post-reading-body"
      className="post-reading-body min-w-0"
      lang={documentLanguage ?? ''}
      dir={documentDirection ?? 'auto'}
      tabIndex={-1}
      onFocusCapture={(event) => position.rememberFocus(event.target as HTMLElement)}
    >
      <div
        ref={(element) => position.setControls(element)}
        data-slot="post-reading-controls"
        className={`mb-3 w-fit max-w-full rounded-xl bg-background p-1${pinDocumentTools ? ' sticky top-24 z-10' : ''}`}
        lang={locale}
      >
        <div className="flex max-w-full flex-wrap items-center gap-1">
          <PostReadingOutlineView outline={outline} position={position} locale={locale} />
          <PostReferenceView references={projection.references} position={position} locale={locale} />
        </div>
      </div>
      {body}
    </div>
  );
}

/** One index per supplied disclosure, then constant-time admission for every image node. No new reads. */
export function ThreadPostReadingBody({
  post,
  reply,
  author,
  pageIndex = 0,
  documentMedia,
  mentions,
  locale = getLocale(),
  readerIdentity,
  isReaderCurrent,
}: {
  post: ThreadPost;
  author?: string | undefined;
  reply?: BoardSource['reply'];
  pageIndex?: number;
  documentMedia?: ThreadDocumentMedia | undefined;
  mentions: DocumentMentions;
  locale?: string;
  readerIdentity?: unknown;
  isReaderCurrent?: () => boolean;
}) {
  const images = useMemo(() => documentImagesForPost(documentMedia, post, pageIndex), [documentMedia, post, pageIndex]);
  const renderImage = useCallback<NonNullable<ComponentProps<typeof DocumentBody>['renderImage']>>(
    (occurrence) => (
      <NativeDocumentImage
        image={images.get(occurrence.mediaId) ?? null}
        mediaId={occurrence.mediaId}
        occurrence={occurrence}
        alt={occurrence.alt}
        locale={locale}
      />
    ),
    [images, locale],
  );
  const renderExtension = useCallback<NonNullable<ComponentProps<typeof DocumentBody>['renderExtension']>>(
    (occurrence) =>
      renderSubjectExtension(
        occurrence,
        post.availability === 'available' && post.revisionId
          ? {
              postId: post.id,
              revisionId: post.revisionId,
              author,
              reply,
            }
          : undefined,
      ),
    [post, author, reply],
  );
  if (post.availability !== 'available') return null;
  return (
    <PreviewImages.Provider value={(id) => images.get(id) ?? null}>
      <PostImageSources key={`${post.id}:${post.revisionId}:${post.sha256}`} locale={locale} enabled={images.size > 0}>
        <PostReadingBody
          readerIdentity={readerIdentity}
          {...(isReaderCurrent ? { isReaderCurrent } : {})}
          wideVisitKey={`current:${post.threadId}:${post.id}:${post.revisionId}:${post.sha256}`}
          document={post.body}
          mentions={mentions}
          locale={locale}
          renderImage={renderImage}
          renderExtension={renderExtension}
        />
      </PostImageSources>
    </PreviewImages.Provider>
  );
}
