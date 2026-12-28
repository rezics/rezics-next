import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
export function Pages({
  page,
  total,
  change,
  disabled,
}: {
  page: number;
  total: number;
  change: (p: number) => void;
  disabled: boolean;
}) {
  if (total <= 1) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button
        type="button"
        className="ui-control"
        variant="outline"
        disabled={disabled || !page}
        onClick={() => change(page - 1)}
      >
        {m.library_import_previous_page()}
      </Button>
      <span>
        {page + 1} / {total}
      </span>
      <Button
        type="button"
        className="ui-control"
        variant="outline"
        disabled={disabled || page + 1 >= total}
        onClick={() => change(page + 1)}
      >
        {m.footprint_next()}
      </Button>
    </div>
  );
}
