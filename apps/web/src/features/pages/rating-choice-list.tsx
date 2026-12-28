import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ScrollArea } from '@rezics/ui/shadcn/scroll-area';
import { cn } from '@rezics/ui/utils';
import { ReviewPageControls, type useReviewPage } from '../../threads/review-page';

/** Keep search and page controls outside the list. Only a page change or a return from an answer moves focus. */
export function RatingChoiceList({
  directory,
  visible = true,
  label,
  className,
  children,
  note,
}: {
  directory: ReturnType<typeof useReviewPage>;
  visible?: boolean;
  label: string;
  className: string;
  children: ReactNode;
  note?: ReactNode;
}) {
  const { pending, failed, page } = directory;
  const list = useRef<HTMLUListElement>(null);
  const last = useRef<HTMLButtonElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  useLayoutEffect(() => {
    if (!visible || pending || !(page || failed)) return;
    const navigation = pager.current;
    const active = navigation?.ownerDocument.activeElement;
    const keepReading =
      turning.current && (active === navigation?.ownerDocument.body || navigation?.contains(active ?? null));
    const target =
      last.current ??
      (keepReading
        ? failed
          ? navigation?.querySelector('button')
          : (list.current?.querySelector<HTMLElement>('button, a[href]') ?? list.current)
        : null);
    last.current = null;
    turning.current = false;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [page, visible, pending, failed]);
  return (
    <>
      {children && (
        <ScrollArea
          className={cn(
            'flex min-w-0 flex-col overflow-hidden data-overflow-y-end:mask-b-from-[calc(100%-1.25rem)] data-overflow-y-start:mask-t-from-[calc(100%-1rem)] focus-within:mask-none *:data-[slot=scroll-area-viewport]:h-auto *:data-[slot=scroll-area-viewport]:min-h-0 *:data-[slot=scroll-area-viewport]:overscroll-contain',
            className,
          )}
        >
          <ul
            ref={list}
            aria-label={label}
            tabIndex={-1}
            aria-busy={pending}
            data-slot="rating-choices"
            className="min-w-0 divide-y pe-2 outline-none"
            onClickCapture={(event) => {
              if (!pending && event.target instanceof Element) last.current = event.target.closest('button');
            }}
          >
            {children}
          </ul>
        </ScrollArea>
      )}
      {note}
      <div
        ref={pager}
        className="shrink-0 empty:hidden"
        onClickCapture={() => {
          turning.current = !pending;
        }}
      >
        <ReviewPageControls {...directory} label={label} />
      </div>
    </>
  );
}
