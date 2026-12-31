import type { VisualNovelSubjectMatch } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Identifier } from '../../renderer/identifier';
import { useCallback, useId, useState } from 'react';
import type { DesktopApi } from '../../shared/desktop';

// Association uses textual matches. The shared Cover component renders its normal placeholder.
const coverSource = () => '';

function pickerSubject({ id, title, type, description }: VisualNovelSubjectMatch): EntityPickerSubject {
  return {
    id,
    title,
    types: [type],
    typeLabel: 'Video game',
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
  const fieldId = useId();
  const label = offer ? 'REZICS game' : 'REZICS game (optional)';
  const [picked, setPicked] = useState<EntityPickerSubject>();
  const selection =
    linkedSubject?.id === subjectId.toLowerCase()
      ? pickerSubject(linkedSubject)
      : picked?.id === subjectId
        ? picked
        : undefined;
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
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={fieldId}>{label}</FieldLabel>
      <EntityPicker
        inputId={fieldId}
        label={label}
        placeholder="Visual novel title or any game link or ID"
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
            {!selection?.distinction?.preview && <Identifier value={subjectId} label="Game" />}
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
    </Field>
  );
}
