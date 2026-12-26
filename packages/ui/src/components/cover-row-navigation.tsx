import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { Button } from '../shadcn/button.tsx';

export type CoverRowNavigation = {
  previous: string;
  next: string;
  placement?: 'before' | 'after';
};

const edgeTolerance = 1;

function scrollToAdjacentCover(row: HTMLDivElement, step: -1 | 1) {
  const direction = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
  const left = row.getBoundingClientRect().left + row.clientLeft;
  const start = direction === 1 ? left : left + row.clientWidth;
  const offsets = Array.from(row.children, (item) => {
    const bounds = item.getBoundingClientRect();
    return direction === 1 ? bounds.left - start : start - bounds.right;
  });
  const offset =
    step === 1
      ? (offsets.find((distance) => distance > edgeTolerance) ?? row.scrollWidth)
      : (offsets.findLast((distance) => distance < -edgeTolerance) ?? -row.scrollWidth);
  row.scrollBy({ left: offset * direction, behavior: 'instant' });
}

export function CoverRowControls({
  rowRef,
  rowId,
  previous,
  next,
  hideWhenFit,
}: CoverRowNavigation & { rowRef: RefObject<HTMLDivElement | null>; rowId: string; hideWhenFit?: boolean }) {
  const [available, setAvailable] = useState({ previous: false, next: false });

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;

    const update = () => {
      const position = Math.abs(row.scrollLeft);
      const previous = position > edgeTolerance;
      const next = row.scrollWidth - row.clientWidth - position > edgeTolerance;
      setAvailable((current) =>
        current.previous === previous && current.next === next ? current : { previous, next },
      );
    };
    const sizes = new ResizeObserver(update);
    const observeItems = () => {
      sizes.disconnect();
      sizes.observe(row);
      for (const item of row.children) sizes.observe(item);
      update();
    };
    const items = new MutationObserver(observeItems);

    observeItems();
    items.observe(row, { childList: true });
    row.addEventListener('scroll', update, { passive: true });
    return () => {
      sizes.disconnect();
      items.disconnect();
      row.removeEventListener('scroll', update);
    };
  }, [rowRef]);

  if (hideWhenFit && !available.previous && !available.next) return null;
  return (
    <div className="flex justify-end gap-2" data-slot="cover-row-controls">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-controls={rowId}
        aria-label={previous}
        disabled={!available.previous}
        focusableWhenDisabled
        className="aria-disabled:cursor-default aria-disabled:opacity-50 ui-touch-target"
        onClick={() => {
          if (rowRef.current) scrollToAdjacentCover(rowRef.current, -1);
        }}
      >
        <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-controls={rowId}
        aria-label={next}
        disabled={!available.next}
        focusableWhenDisabled
        className="aria-disabled:cursor-default aria-disabled:opacity-50 ui-touch-target"
        onClick={() => {
          if (rowRef.current) scrollToAdjacentCover(rowRef.current, 1);
        }}
      >
        <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
      </Button>
    </div>
  );
}
