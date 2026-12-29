import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils.ts';
import type { ResourcePreviewData } from './resource-preview.tsx';
import { ContentItemHeading, ContentItemTitleLink } from './content-item.tsx';
import { independentControlsClassName } from './content-interaction.ts';
import { ListRow } from './list-row.tsx';

export type SearchResultRowProps = {
  as?: 'li' | 'div';
  title: ReactNode;
  href: string;
  titleLang?: string | undefined;
  linkPreview?: ResourcePreviewData | undefined;
  titleLabel?: string | undefined;
  visual?: ReactNode;
  titleContext?: ReactNode;
  /** A single short action next to the title. Longer controls belong in trailing. */
  titleAction?: ReactNode;
  matchEvidence?: ReactNode;
  metadata?: ReactNode;
  preview?: ReactNode;
  trailing?: ReactNode;
  forceOverlay?: boolean;
};

// Let the browser select the actual text under the stretched link on a mouse drag.
// Capture a stationary press for the anchor so clicks keep native navigation and return focus.
const selectableLink = {
  draggable: false,
  onPointerDown(event) {
    const link = event.currentTarget;
    delete link.dataset.selectText;
    const doc = link.ownerDocument;
    if (!event.isTrusted || event.pointerType !== 'mouse' || event.button !== 0 || !event.isPrimary) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (typeof doc.caretPositionFromPoint !== 'function') return;

    link.dataset.selectText = '';
    const { clientX, clientY, pointerId } = event;
    const start = doc.caretPositionFromPoint(clientX, clientY);
    const row = link.closest('[data-slot="list-row"]');
    if (start?.offsetNode.nodeType !== Node.TEXT_NODE || !row?.contains(start.offsetNode)) {
      delete link.dataset.selectText;
      return;
    }
    doc.getSelection()?.collapse(start.offsetNode, start.offset);
    link.setPointerCapture(pointerId);
    // Once the pointer travels past a small click tolerance, let selection follow the underlying text.
    function release(move: PointerEvent) {
      if (move.pointerId !== pointerId || Math.hypot(move.clientX - clientX, move.clientY - clientY) < 4) return;
      link.releasePointerCapture(pointerId);
    }
    link.addEventListener('pointermove', release);
    link.addEventListener('lostpointercapture', () => link.removeEventListener('pointermove', release), { once: true });
  },
  onClick(event) {
    const link = event.currentTarget;
    if (!event.detail || !link.hasAttribute('data-select-text')) return;
    if (link.ownerDocument.getSelection()?.isCollapsed === false) event.preventDefault();
  },
} satisfies AnchorHTMLAttributes<HTMLAnchorElement>;

/** A search result with one primary destination and independent metadata and trailing controls. */
export function SearchResultRow({
  as = 'li',
  title,
  href,
  titleLang,
  linkPreview,
  titleLabel,
  visual,
  titleContext,
  titleAction,
  matchEvidence,
  metadata,
  preview,
  trailing,
  forceOverlay = false,
}: SearchResultRowProps) {
  // Keep short prefixes on the first line of titles containing a long, unbroken identifier.
  const readableTitle =
    typeof title === 'string' && /\S{24}/u.test(title)
      ? title.split(/(\S{24,})/u).map((part, index) =>
          index % 2 ? (
            <span key={index} className="break-all">
              {part}
            </span>
          ) : (
            part
          ),
        )
      : title;
  return (
    <ListRow as={as} forceOverlay={forceOverlay} className="flex min-w-0 items-start gap-3 py-3 sm:gap-4 sm:py-4">
      {visual == null ? null : (
        <div data-content-item-slot="visual" className={cn('shrink-0', independentControlsClassName)}>
          {visual}
        </div>
      )}
      <div
        data-slot="item-content"
        className={cn(
          'min-w-0 flex-1',
          trailing != null && 'sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-4',
        )}
      >
        <div className="min-w-0 wrap-anywhere">
          {titleContext != null && <div className={independentControlsClassName}>{titleContext}</div>}
          <div className={titleAction == null ? 'contents' : 'flex items-start justify-between gap-2'}>
            <ContentItemHeading
              lang={titleLang}
              dir="auto"
              data-slot="member-list-row-title"
              className="min-w-0 self-center text-[17px] leading-snug font-semibold sm:text-lg md:text-xl"
            >
              <ContentItemTitleLink
                {...selectableLink}
                href={href}
                linkPreview={linkPreview}
                aria-label={titleLabel}
                lang={titleLang}
                data-slot="list-row-link"
                className="block data-select-text:active:contents data-select-text:active:after:hidden after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
              >
                <span className="block text-balance wrap-anywhere">{readableTitle}</span>
              </ContentItemTitleLink>
            </ContentItemHeading>
            {titleAction != null && (
              <div
                data-content-item-slot="title-action"
                className={cn('max-w-[40%] shrink-0 max-md:-my-1', independentControlsClassName)}
              >
                {titleAction}
              </div>
            )}
          </div>
          {metadata == null ? null : (
            <div
              data-content-item-slot="metadata"
              className={cn(
                'mt-1 flex min-w-0 flex-col gap-1 text-sm text-muted-foreground',
                independentControlsClassName,
              )}
            >
              {metadata}
            </div>
          )}
          {preview == null ? null : (
            <div
              data-content-item-slot="preview"
              className={cn('mt-1.5 min-w-0 text-sm leading-relaxed', independentControlsClassName)}
            >
              {preview}
            </div>
          )}
          {matchEvidence != null && <div className={independentControlsClassName}>{matchEvidence}</div>}
        </div>
        {trailing == null ? null : (
          <div
            data-content-item-slot="trailing"
            className={cn(
              'mt-3 min-w-0 max-w-48 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:text-right',
              independentControlsClassName,
            )}
          >
            {trailing}
          </div>
        )}
      </div>
    </ListRow>
  );
}
