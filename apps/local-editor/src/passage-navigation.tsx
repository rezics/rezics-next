import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export function PassageNavigation({
  previous,
  next,
  onPrevious,
  onNext,
  children,
  arrowKeys,
}: {
  previous: string;
  next: string;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
  children: ReactNode;
  arrowKeys?: boolean;
}) {
  return (
    <div className="mx-auto flex w-full max-w-xs items-center justify-between gap-1 text-xs text-muted-foreground tabular-nums">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="ui-touch-target aria-disabled:pointer-events-none aria-disabled:opacity-40"
        aria-label={previous}
        title={previous}
        aria-keyshortcuts={arrowKeys ? 'ArrowLeft' : undefined}
        disabled={!onPrevious}
        focusableWhenDisabled
        onClick={onPrevious}
      >
        <ChevronLeft aria-hidden />
      </Button>
      <span role="status" aria-atomic="true" className="text-center">
        {children}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="ui-touch-target aria-disabled:pointer-events-none aria-disabled:opacity-40"
        aria-label={next}
        title={next}
        aria-keyshortcuts={arrowKeys ? 'ArrowRight' : undefined}
        disabled={!onNext}
        focusableWhenDisabled
        onClick={onNext}
      >
        <ChevronRight aria-hidden />
      </Button>
    </div>
  );
}
