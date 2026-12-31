import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Undo2 } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { ConversationPostVisible } from './conversation-visibility';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { CommentTimeLink } from './comment-time-link';
import { projectPostReading } from './post-reference-list';
import { InlineReadingOutline, PostReadingOutlineView } from './post-reading-outline-view';
import { PostReadingPosition } from './post-reading-position';
import { PostReferenceView } from './post-reference-view';
import { WideDocumentReading } from './wide-document-inspector';
import './post-reading.css';

export type RenderReadingTools = (tools: ReactNode) => ReactNode;
export const ReadingToolsLayout = createContext<RenderReadingTools | undefined>(undefined);

type ReadingProps = Omit<ComponentProps<typeof DocumentBody>, 'footnoteNavigation'> & {
  /** A native document language/direction, independent of the interface locale. */
  documentLanguage?: string | null;
  inlineOutline?: boolean;
  translationRevisionId?: string;
  onFollowReference?: () => void;
  documentDirection?: 'ltr' | 'rtl' | 'auto';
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
  inlineOutline,
  translationRevisionId,
  onFollowReference,
  documentDirection,
  returnFromFootnotes = false,
  locale = getLocale(),
  headingAttributes: callerAttributes,
  onDisclosureChange: callerDisclosure,
  ...props
}: ReadingProps & { position: PostReadingPosition }) {
  const namespace = `reading-${useId().replaceAll(':', '')}`;
  const focusBoundaryRef = useRef<HTMLDivElement | null>(null);
  const [disclosed, setDisclosed] = useState<ReadonlySet<number>>(() => new Set());
  const time = useContext(CommentTimeLink);
  const { projection, moments } = useMemo(() => {
    const moments = new Map<number, { label: string; seconds: number }>();
    function inlineControl(occurrence: number, href: string, label: string) {
      const seconds = time?.resolve(href, label);
      if (seconds === undefined) return false;
      moments.set(occurrence, { label, seconds });
      return true;
    }
    const projection = projectPostReading(
      props.document,
      disclosed,
      { mentions: props.mentions ?? {}, locale },
      undefined,
      time ? inlineControl : undefined,
    );
    return { projection, moments };
  }, [props.document, props.mentions, disclosed, locale, time]);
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
      const moment = moments.get(occurrence);
      if (moment && time)
        return {
          className: 'font-medium text-destination! tabular-nums',
          'aria-label': m.video_comment_seek({ time: moment.label }, { locale: locale as never }),
          onClick: (event: MouseEvent<HTMLAnchorElement>) => {
            if (
              !position.isCurrent() ||
              event.defaultPrevented ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            time.seek(moment.seconds);
          },
        };
      if (!projection.references.byPosition.has(occurrence)) return undefined;
      const entry = projection.references.byPosition.get(occurrence)!;
      return {
        id: `${namespace}-r-${entry.ordinal}`,
        ref: (element: HTMLAnchorElement | null) => position.bindReference(occurrence, element),
      };
    },
    [namespace, position, projection.references.byPosition, moments, time, locale],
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
  const visible = useContext(ConversationPostVisible);
  const body = useMemo(() => {
    const bodyProps = {
      ...props,
      linkedVideos: visible && (props.linkedVideos ?? false),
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
    props.renderMedia,
    props.renderVideo,
    props.linkedVideos,
    visible,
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
  const renderTools = useContext(ReadingToolsLayout);
  // Sections and References replace the same visit bookmark. Only the last jump can be undone.
  const [jump, setJump] = useState<'section' | 'reference'>();
  const options = { locale: locale as never };
  const returnLabel =
    jump === 'reference' ? m.post_references_return_previous({}, options) : m.post_sections_return({}, options);
  const tools = (
    <>
      {!inlineOutline && (
        <PostReadingOutlineView
          outline={outline}
          position={position}
          locale={locale}
          onJump={() => setJump('section')}
        />
      )}
      <PostReferenceView
        references={projection.references}
        position={position}
        locale={locale}
        onJump={() => setJump('reference')}
      />
      {jump && (
        <Button
          type="button"
          variant="ghost"
          className="ui-control ms-auto"
          title={returnLabel}
          aria-label={returnLabel}
          onClick={() => {
            if (!position.requestReturn()) return;
            position.complete();
            if (position.isCurrent()) setJump(undefined);
          }}
        >
          <Undo2 aria-hidden className="size-4 rtl:rotate-180" />
          {m.post_sections_return_short({}, options)}
        </Button>
      )}
    </>
  );
  return (
    <div
      ref={setRoot}
      data-slot="post-reading-body"
      data-translation-revision={translationRevisionId}
      onClickCapture={
        onFollowReference
          ? (event) => {
              if (event.target instanceof Element && event.target.closest('a[href]')) onFollowReference();
            }
          : undefined
      }
      className="post-reading-body min-w-0"
      lang={documentLanguage ?? ''}
      dir={documentDirection ?? 'auto'}
      tabIndex={-1}
      onFocusCapture={(event) => position.rememberFocus(event.target as HTMLElement)}
    >
      <div
        data-slot="post-reading-controls"
        data-post-navigation={!renderTools && !inlineOutline && outline.entries.length > 0 ? '' : undefined}
        className={renderTools ? 'mb-2' : 'mx-auto mb-3 max-w-(--post-prose-measure)'}
        lang={locale}
      >
        {renderTools ? renderTools(tools) : <div className="flex max-w-full flex-wrap items-center gap-1">{tools}</div>}
        {inlineOutline && <InlineReadingOutline outline={outline} position={position} locale={locale} />}
      </div>
      {/* Embedded readers own their own controls. */}
      {renderTools ? <ReadingToolsLayout.Provider value={undefined}>{body}</ReadingToolsLayout.Provider> : body}
    </div>
  );
}
