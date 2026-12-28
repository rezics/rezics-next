import { Button } from '@rezics/ui/shadcn/button';
import type { Labels } from './copy';
import type { useScan } from './scan';

export function Status<T>({
  t,
  scan,
  restart,
}: {
  t: Labels;
  scan: ReturnType<typeof useScan<T>>;
  restart: () => void;
}) {
  const { pass, pause, resume } = scan;
  if (!pass) return <p role="status">{t.loading}</p>;
  const { status } = pass;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <p role="status">
        {t.checked} · {pass.scanned}
        {' · '}
        {status === 'running'
          ? t.loading
          : status === 'failed'
            ? t.failed
            : status === 'restart'
              ? t.refresh
              : pass.cursor
                ? t.unfinished
                : t.end}
      </p>
      {status !== 'done' && (
        <Button
          type="button"
          variant="outline"
          className="ui-control-sm"
          onClick={status === 'running' ? pause : status === 'restart' ? restart : resume}
        >
          {status === 'running' ? t.stop : status === 'restart' ? t.start : status === 'failed' ? t.retry : t.resume}
        </Button>
      )}
    </div>
  );
}
