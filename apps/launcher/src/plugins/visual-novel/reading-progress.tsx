import type { Instance } from '@rezics/launcher-contract';
import { Progress } from '@rezics/ui/shadcn/progress';
import { Button } from '@rezics/ui/shadcn/button';
import { readingMetadata, type ReadingIndex } from '../../renderer/library/model/library-model';

export function ReadingProgress({
  instance,
  journals,
  selectPanel,
}: {
  instance: Instance;
  journals?: ReadingIndex | undefined;
  selectPanel: (panel: string, focusId: string) => void;
}) {
  const progress = readingMetadata(instance, journals);
  if (!progress) return null;
  const record = journals?.get(instance.id);
  const [status, routes, rating] = progress;
  return (
    <section className="section-heading" aria-label="Reading progress">
      <div className="grid min-w-0 gap-1">
        <div className="flex items-center gap-3 text-sm">
          <strong>{status}</strong>
          {rating && <span className="muted">Rating {rating}</span>}
        </div>
        {record && record.totalRoutes > 0 && (
          <Progress
            className="gap-1"
            aria-label="Route progress"
            value={record.completedRoutes}
            max={record.totalRoutes}
            aria-valuetext={record.completedRoutes + ' of ' + record.totalRoutes + ' complete'}
          >
            <span className="muted">{routes} complete</span>
          </Progress>
        )}
      </div>
      <Button size="sm" variant="outline" onClick={() => selectPanel('journal', 'vn-journal-heading')}>
        Open journal
      </Button>
    </section>
  );
}
