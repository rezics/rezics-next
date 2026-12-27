import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const movePageSize = 20;

export function MovePages({
  page,
  total,
  previous,
  next,
  go,
}: {
  page: number;
  total: number;
  previous: string;
  next: string;
  go: (page: number) => void;
}) {
  if (total <= movePageSize) return null;
  const start = page * movePageSize;
  return (
    <div className="ms-auto flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ui-touch-target"
        aria-label={previous}
        disabled={!page}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
      </Button>
      <span className="text-xs tabular-nums" role="status">
        {start + 1}–{Math.min(start + movePageSize, total)} / {total}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ui-touch-target"
        aria-label={next}
        disabled={start + movePageSize >= total}
        onClick={() => go(page + 1)}
      >
        <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
      </Button>
    </div>
  );
}
