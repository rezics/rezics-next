import type { Instance } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { readingMetadata, type ReadingIndex } from '../../renderer/library-model';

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
  return (
    <section className="section-heading" aria-label="Reading progress">
      <MetaLine items={progress} />
      <Button size="sm" variant="outline" onClick={() => selectPanel('journal', 'game-panel-journal')}>
        Open journal
      </Button>
    </section>
  );
}
