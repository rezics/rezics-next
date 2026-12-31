import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils.ts';
import { ContentItem, type ContentItemProps } from './content-item.tsx';

// Let the browser select the actual text under the stretched link on a mouse drag.
// Capture a stationary press for the anchor so clicks keep native navigation and return focus.
const selectableLink = {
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

export function FeedCardHeader({ children, menu }: { children?: ReactNode; menu: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-1" data-slot="feed-card-header">
      <div className="min-w-0 flex-1 self-center">{children}</div>
      <div className="contents" data-slot="feed-card-menu">
        {menu}
      </div>
    </div>
  );
}

export function FeedCardVisual({
  children,
  shape = 'portrait',
  className,
}: {
  children: ReactNode;
  shape?: 'portrait' | 'square' | 'landscape';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'pointer-events-none shrink-0 [&_button]:pointer-events-auto',
        shape === 'landscape' ? 'w-14' : shape === 'square' ? 'w-8' : 'w-6',
        className,
      )}
    >
      {children}
    </div>
  );
}

export type FeedCardProps = ContentItemProps & {
  byline?: ReactNode;
  menu?: ReactNode;
};

/** One reading row across streams, search results and catalogues. Each caller supplies only its admitted actions. */
export function FeedCard({ visual, menu, byline, primaryLinkProps, context, className, ...props }: FeedCardProps) {
  return (
    <ContentItem
      {...props}
      density="compact"
      railPlacement="below"
      primaryLinkProps={{
        ...primaryLinkProps,
        draggable: false,
        className: cn('data-select-text:active:contents', primaryLinkProps?.className),
        onPointerDown(event) {
          primaryLinkProps?.onPointerDown?.(event);
          if (!event.defaultPrevented) selectableLink.onPointerDown(event);
        },
        onClick(event) {
          selectableLink.onClick(event);
          if (!event.defaultPrevented) primaryLinkProps?.onClick?.(event);
        },
      }}
      className={cn(
        'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] wrap-anywhere [--action-fill:transparent]',
        '[&_[data-content-item-slot=context]]:mb-0 [&_[data-content-item-slot=preview]]:mt-1.5 [&_[data-content-item-slot=metadata]]:mt-1',
        '[&_[data-content-item-slot=title]]:text-[15px] [&_[data-content-item-slot=title]]:text-foreground [&_[data-content-item-slot=title]]:font-medium',
        '[&_:has(>[data-content-item-slot=actions])]:mt-1.5 @max-[22rem]/content-item:[&_[data-slot=feed-action-bar]>[data-slot=action-bar]]:gap-x-1',
        className,
      )}
      context={
        typeof context === 'function'
          ? context
          : (heading) => (
              <>
                {context}
                <FeedCardHeader menu={menu}>
                  <div className="flex min-w-0 items-center gap-2">
                    {visual && (
                      <div data-content-item-slot="visual" className="shrink-0">
                        {visual}
                      </div>
                    )}
                    <div className="-mx-1 flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-0.5 overflow-x-clip px-1">
                      {heading}
                      {byline && (
                        <div data-slot="feed-card-byline" className="relative min-w-0 max-w-full empty:hidden">
                          <span className="absolute -start-2.5" aria-hidden>
                            ·
                          </span>
                          {byline}
                        </div>
                      )}
                    </div>
                  </div>
                </FeedCardHeader>
              </>
            )
      }
    />
  );
}
