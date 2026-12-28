import { ChapterDestination } from '../plan/destination';
import { sameResource, type CollectionTarget, type PresentedReadingDestination } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { memberLabel } from '../collection-resource';
import { COLLECTION_PRIVATE_COPY_LIMIT } from './collection-private-copy';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState, type Ref } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { CollectionNoteReader } from '../reader/collection-note-reader';
import { collectionPrivateCopyLabels } from './collection-private-copy-labels';
import { CollectionTextInputHelp, collectionTextInputAttributes } from './collection-text-input-field';

export type CopyReading = {
  id: string;
  target: CollectionTarget;
  position: number;
  sourceNote: string | null;
  destination?: PresentedReadingDestination;
};
export type ReadingDraft = CopyReading & { note: string };

export function CopyReadingContext({
  row,
  draft,
  occurrence,
}: {
  row: CopyReading;
  draft?: ReadingDraft | undefined;
  occurrence?: string | undefined;
}) {
  const labels = collectionPrivateCopyLabels(getLocale());
  return (
    <>
      <ChapterDestination subjectId={row.target.id} destination={row.destination} />
      {draft && (draft.position !== row.position || draft.sourceNote !== row.sourceNote) && (
        <div className="flex flex-wrap gap-x-3 font-medium">
          {draft.position !== row.position && (
            <span>
              {labels.previous} {draft.position}
            </span>
          )}
          {draft.sourceNote !== row.sourceNote && <span>{labels.updated}</span>}
        </div>
      )}
      {row.sourceNote && (
        <CollectionNoteReader
          key={row.sourceNote}
          note={row.sourceNote}
          occurrence={occurrence ?? labels.sourceItem(row.position)}
          className="border-s-2 ps-3"
        />
      )}
    </>
  );
}

export function CopyReadingNote({
  draft,
  position,
  occurrence,
  submitted,
  change,
}: {
  draft: ReadingDraft;
  position: number;
  occurrence?: string | undefined;
  submitted: boolean;
  change: (note: string) => void;
}) {
  const labels = collectionPrivateCopyLabels(getLocale());
  const id = useId();
  const field = { id, field: 'note' as const, value: draft.note, submitted };
  return (
    <Field className="min-w-0 gap-1">
      <FieldLabel htmlFor={id}>
        {labels.note}
        <span className="sr-only">{occurrence ?? labels.sourceItem(position)}</span>
      </FieldLabel>
      <Textarea
        id={id}
        rows={2}
        className="max-h-48 min-h-16 min-w-0 field-sizing-fixed"
        value={draft.note}
        onChange={(event) => change(event.currentTarget.value)}
        {...collectionTextInputAttributes(field)}
      />
      <CollectionTextInputHelp {...field} />
    </Field>
  );
}

export function CopyReadingChoices({
  choices,
  drafts,
  rows,
  missing,
  change,
  canChange,
  expanded,
  previewing,
  preview,
  refreshing,
}: {
  choices: Ref<HTMLFieldSetElement>;
  drafts: ReadonlyMap<string, ReadingDraft>;
  rows: readonly (CopyReading & { title: NonNullable<ReturnType<typeof memberLabel>> })[];
  missing: readonly ReadingDraft[];
  change: (id: string, value?: ReadingDraft) => void;
  canChange: () => boolean;
  expanded: boolean;
  previewing: boolean;
  preview: (trigger: HTMLButtonElement) => void;
  refreshing: boolean;
}) {
  const labels = collectionPrivateCopyLabels(getLocale());
  const [removing, setRemoving] = useState<string>();
  const count = drafts.size;
  function changeDraft(id: string, value?: ReadingDraft) {
    if (!canChange()) return;
    setRemoving(undefined);
    change(id, value);
  }
  return (
    <>
      <fieldset ref={choices} tabIndex={-1} className="min-w-0" disabled={previewing || refreshing}>
        <legend>{labels.selectionHelp}</legend>
        {missing.map((draft) => (
          <div key={draft.id} className="space-y-2 py-2">
            <p role="alert">
              {labels.sourceItem(draft.position)} · {labels.missing}
            </p>
            {draft.note && <p className="whitespace-pre-wrap wrap-anywhere">{draft.note}</p>}
            <Button className="ui-control" type="button" variant="outline" onClick={() => changeDraft(draft.id)}>
              {labels.remove}
            </Button>
          </div>
        ))}
        <div className="mt-2 max-h-80 divide-y overflow-y-auto">
          {rows.map((row) => {
            const draft = drafts.get(row.id);
            const mismatch = draft && !sameResource(row.target, draft.target);
            return (
              <div key={row.id} className="min-w-0 pb-2">
                <label className="ui-touch-target flex min-w-0 items-center gap-3 py-1 font-medium">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={!!draft && !mismatch}
                    disabled={mismatch || (count >= COLLECTION_PRIVATE_COPY_LIMIT && !draft)}
                    onChange={(event) => {
                      if (!canChange()) return;
                      if (event.currentTarget.checked && count < COLLECTION_PRIVATE_COPY_LIMIT)
                        changeDraft(row.id, {
                          id: row.id,
                          target: row.target,
                          position: row.position,
                          sourceNote: row.sourceNote,
                          note: '',
                        });
                      else if (draft?.note) setRemoving(row.id);
                      else changeDraft(row.id);
                    }}
                  />
                  <span lang={row.title.lang ?? undefined} className="min-w-0 wrap-anywhere">
                    {m.library_member_occurrence({
                      title: row.title.text || m.subject_value_unlabelled(),
                      position: row.position,
                    })}
                  </span>
                </label>
                <div className="ms-7 space-y-1">
                  {expanded && <CopyReadingContext row={row} draft={mismatch ? undefined : draft} />}
                  {draft && !mismatch && removing === row.id && (
                    <div className="space-y-2">
                      <p className="whitespace-pre-wrap">
                        {labels.note} · {draft.note}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          className="ui-control"
                          type="button"
                          variant="outline"
                          onClick={() => setRemoving(undefined)}
                        >
                          {m.editor_cancel()}
                        </Button>
                        <Button
                          className="ui-control"
                          type="button"
                          variant="destructive"
                          onClick={() => changeDraft(row.id)}
                        >
                          {labels.remove}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
      <p role="status">
        {previewing ? m.library_filtered_add_working() : m.library_collection_selection_count({ count })}
      </p>
      <Button
        className="ui-control"
        type="button"
        disabled={count === 0 || previewing || refreshing || !!missing.length || !!removing}
        onClick={(event) => preview(event.currentTarget)}
      >
        {labels.preview}
      </Button>
    </>
  );
}
