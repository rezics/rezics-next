import type { VisualNovelSubjectMatch } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Identifier } from '../../renderer/identifier';
import { useCallback, useState } from 'react';
import type { DesktopApi } from '../../shared/desktop';

// Association uses textual matches. The shared Cover component renders its normal placeholder.
const coverSource = () => '';

function pickerSubject({ id, title, type, description }: VisualNovelSubjectMatch): EntityPickerSubject {
  return {
    id,
    title,
    types: [type],
    typeLabel: 'Visual novel',
    cover: null,
    ...(description && { detail: description }),
  };
}

export function VisualNovelSubjectPicker({
  api,
  subjectId,
  linkedSubject,
  detectedTitle,
  offer = false,
  change,
  disabled = false,
}: {
  api: Pick<DesktopApi, 'searchVisualNovelSubjects' | 'cancelVisualNovelSubjectSearch'>;
  subjectId: string;
  linkedSubject?: VisualNovelSubjectMatch | undefined;
  detectedTitle?: string | undefined;
  offer?: boolean;
  change: (id: string) => void;
  disabled?: boolean;
}) {
  const [picked, setPicked] = useState<EntityPickerSubject>();
  const selection =
    linkedSubject?.id === subjectId ? pickerSubject(linkedSubject) : picked?.id === subjectId ? picked : undefined;
  const search = useCallback(
    async (query: string, signal: AbortSignal, cursor?: string) => {
      signal.throwIfAborted();
      const requestId = crypto.randomUUID();
      const cancel = () => void api.cancelVisualNovelSubjectSearch(requestId).catch(() => {});
      signal.addEventListener('abort', cancel, { once: true });
      try {
        const results = await api.searchVisualNovelSubjects(query, requestId, cursor);
        signal.throwIfAborted();
        return { items: results.matches.map(pickerSubject), next: results.next };
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    },
    [api],
  );

  return (
    <div className="grid min-w-0 gap-2">
      <EntityPicker
        label="Find a visual novel on REZICS"
        placeholder="Search by title, REZICS link or ID"
        search={{ page: search }}
        inlineResults
        suggestedSearch={{
          query: subjectId ? undefined : detectedTitle,
          label: offer ? 'Search entered title' : 'Search detected title',
        }}
        preserveSelectionOnSearch
        src={coverSource}
        disabled={disabled}
        value={selection ? [selection] : []}
        onValueChange={([value]) => {
          setPicked(value);
          change(value?.id ?? '');
        }}
      />
      {subjectId && (
        <div className="actions">
          <span className="muted">
            {offer ? 'Selected' : 'Linked'} · {selection && <bdi>{selection.title} </bdi>}
            {!selection?.distinction?.preview && <Identifier value={subjectId} label="Visual novel" />}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            className="justify-self-start"
            onClick={() => {
              setPicked(undefined);
              change('');
            }}
          >
            {offer ? 'Clear selection' : 'Remove link'}
          </Button>
        </div>
      )}
    </div>
  );
}
