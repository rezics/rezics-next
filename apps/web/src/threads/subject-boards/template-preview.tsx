import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { BoardLayout } from './layout';
import { readInput } from './editor-input';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

/** Review only. No reply, export, disclosure registration or links which could discard the current writing. */
export function TemplatePreviewContent({ occurrence }: { occurrence: DocumentExtensionOccurrence }) {
  const input = readInput(occurrence);
  const data = input && !('markers' in input) ? input : null;
  const ids = data
    ? 'items' in data
      ? data.items.flatMap((item) => (item.subjectId ? [item.subjectId] : []))
      : [data.subjectId]
    : [];
  const previews = usePreviews(ids);
  if (!data) return occurrence.fallback;
  const retry = ids.some(previews.error) ? (
    <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => previews.retry()}>
      {m.board_directory_retry()}
    </Button>
  ) : null;
  if (!('items' in data))
    return retry ?? <Preview entry={data} placement={occurrence.context} record={previews.get(data.subjectId)} />;
  return (
    <>
      {retry}
      <BoardLayout
        board={data}
        renderItem={(entry) => (
          <Preview entry={entry} defaults={data.style} placement={data.kind} record={previews.get(entry.subjectId)} />
        )}
      />
    </>
  );
}
