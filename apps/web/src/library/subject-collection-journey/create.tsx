import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { createCollection, readNewCollection } from '../collections/editor/collection-edit';
import type { CollectionTypeOption } from '../collections/collection-presentation';
import type { CapturedChooserTarget } from './model';

const NewCollectionForm = lazy(async () => ({ default: (await import('../collections/editor/new-collection-form')).NewCollectionForm }));

/** Reuse the full editor and leave adding the Subject to its own explicit review. */
export function SubjectCollectionCreation({
  csrfToken,
  title,
  onReturn,
}: {
  csrfToken: string;
  title: string;
  onReturn: (created: CapturedChooserTarget | null) => void;
}) {
  const [open, setOpen] = useState(true);
  const [types, setTypes] = useState<CollectionTypeOption[] | null>();
  const confirmDeparture = useRef<() => Promise<boolean>>(null);
  const created = useRef<CapturedChooserTarget | null>(null);
  useEffect(() => {
    let current = true;
    void readNewCollection().then(
      (result) => {
        if (current) setTypes(result.types);
      },
      () => {
        if (current) setTypes(null);
      },
    );
    return () => {
      current = false;
    };
  }, []);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={async (next) => {
        if (!next && (!confirmDeparture.current || (await confirmDeparture.current()))) setOpen(false);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onReturn(created.current);
      }}
      title={m.library_collection_new()}
      description={m.library_subject_chooser_create({ title })}
      closeLabel={m.action_cancel()}
      finalFocus={() => false}
    >
      <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
        {types === undefined ? (
          <p role="status">{m.candidate_loading()}</p>
        ) : (
          <NewCollectionForm
            csrfToken={csrfToken}
            types={types}
            sender={createCollection}
            confirmDeparture={confirmDeparture}
            onCreated={(target) => {
              created.current = { ...target, created: true };
              setOpen(false);
            }}
          />
        )}
      </Suspense>
    </ResponsiveDialog>
  );
}
