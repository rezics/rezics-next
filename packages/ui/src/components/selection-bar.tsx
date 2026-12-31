import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { EllipsisIcon, XIcon } from 'lucide-react';
import { Button } from '../shadcn/button.tsx';
import { useIsMobile } from '../hooks/use-mobile';
import { Menu } from './menu.tsx';

export interface SelectionBarProps {
  count: number;
  label: (count: number) => ReactNode;
  actions: ReactNode;
  primaryAction?: ReactNode;
  statusMessage?: ReactNode;
  onCancel: () => void;
  cancelLabel: string;
  moreLabel: string;
  ariaLabel?: string;
  bottomOffset?: string;
  /** Mount after the results, in the column the bar should stay centered on. */
  floating?: boolean;
}

const bottomInset = 'max(env(safe-area-inset-bottom, 0px), var(--bottom-nav-height, 0px))';

function useFloatingSelection(floating: boolean) {
  const slot = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const space = slot.current;
    const bar = space?.firstElementChild;
    const list = space?.parentElement;
    if (!floating || !space || !bar || !list) return;
    const view = space.ownerDocument.defaultView;
    if (!view?.ResizeObserver) return;
    // Remounted lists can restore focus to More before the first resize notification.
    const measure = () => setCompact(space.clientWidth > 0 && space.clientWidth < 768);
    measure();
    let frame: number | undefined;
    const update = () => {
      frame ??= view.requestAnimationFrame(() => {
        frame = undefined;
        const bounds = bar.getBoundingClientRect();
        // A desktop rail can leave the list narrower than a tablet.
        measure();
        space.style.height = `calc(${bounds.height}px + 1.5rem)`;
        const target = space.ownerDocument.activeElement;
        if (!target || !list.contains(target) || space.contains(target) || !target.matches(':focus-visible')) return;
        const focus = target.getBoundingClientRect();
        if (focus.right <= bounds.left || focus.left >= bounds.right || focus.height > bounds.top) return;
        const overlap = focus.bottom - bounds.top + 6;
        if (overlap > 0) view.scrollBy({ top: overlap, behavior: 'instant' });
      });
    };
    // Translated commands and status messages can change the bar's height.
    const observer = new view.ResizeObserver(update);
    observer.observe(bar);
    observer.observe(space);
    update();
    list.addEventListener('focusin', update);
    return () => {
      observer.disconnect();
      list.removeEventListener('focusin', update);
      if (frame !== undefined) view.cancelAnimationFrame(frame);
    };
  }, [floating]);
  return { slot, compact };
}

export function SelectionBar({
  count,
  label,
  actions,
  primaryAction,
  statusMessage,
  onCancel,
  cancelLabel,
  moreLabel,
  ariaLabel,
  bottomOffset = bottomInset,
  floating = false,
}: SelectionBarProps) {
  const hasSecondaryActions = actions != null && typeof actions !== 'boolean';
  const mobile = useIsMobile();
  const { slot, compact } = useFloatingSelection(floating);
  const bar = (
    <div
      role={ariaLabel ? 'region' : undefined}
      aria-label={ariaLabel}
      data-slot="selection-bar"
      className={
        floating
          ? 'fixed z-40 grid w-[100cqw] max-w-[100cqw] grid-cols-[minmax(5.25rem,1fr)_minmax(0,max-content)] items-center gap-1 rounded-2xl border bg-background p-1.5 ps-3 text-sm wrap-anywhere shadow-lg md:w-max md:gap-4 md:p-2.5 md:ps-4'
          : 'fixed inset-x-0 z-40 flex flex-wrap items-center justify-between gap-2 wrap-anywhere border-t bg-background p-3'
      }
      style={{ bottom: floating ? `calc(${bottomOffset} + 0.625rem)` : bottomOffset }}
    >
      {statusMessage ? (
        <p role="status" className="col-span-full w-full text-sm">
          {statusMessage}
        </p>
      ) : null}
      <span
        aria-live="polite"
        aria-atomic="true"
        className={floating ? 'min-w-0 text-balance font-medium tabular-nums' : undefined}
      >
        {label(count)}
      </span>
      <div
        className={
          floating
            ? 'flex min-w-0 items-center justify-end gap-1 md:gap-2 [&>.ui-control]:shrink'
            : 'ms-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2'
        }
      >
        {primaryAction}
        {hasSecondaryActions &&
          (mobile || (floating && compact) ? (
            // A command can retire this whole selection, including its sheet.
            <Menu
              closeOnNavigation
              title={moreLabel}
              content={actions}
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="ui-touch-target"
                  data-selection-more=""
                  aria-label={moreLabel}
                >
                  <EllipsisIcon aria-hidden="true" />
                </Button>
              }
            />
          ) : (
            actions
          ))}
        {floating ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            aria-label={cancelLabel}
            title={cancelLabel}
            onClick={onCancel}
          >
            <XIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button type="button" variant="outline" className="ui-control" onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
      </div>
    </div>
  );
  return floating ? (
    <div ref={slot} className="@container flex w-full min-w-0 justify-center">
      {bar}
    </div>
  ) : (
    bar
  );
}
