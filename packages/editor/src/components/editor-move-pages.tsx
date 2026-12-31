import { IndexedPageNavigation } from '@rezics/ui/page-navigation';

export const movePageSize = 20;

export function MovePages({
  page,
  total,
  label,
  previous,
  next,
  go,
}: {
  page: number;
  total: number;
  label: string;
  previous: string;
  next: string;
  go: (page: number) => void;
}) {
  if (total <= movePageSize) return null;
  const start = page * movePageSize;
  return (
    <div className="ms-auto flex flex-wrap items-center justify-center gap-x-3">
      <span className="text-xs tabular-nums">
        {start + 1}–{Math.min(start + movePageSize, total)} / {total}
      </span>
      <IndexedPageNavigation
        labels={{ navigation: label, previous, next }}
        className="mx-0 w-auto py-0"
        page={page + 1}
        pages={Math.ceil(total / movePageSize)}
        onPageChange={(target) => go(target - 1)}
      />
    </div>
  );
}
