import { useEffect, useState } from 'react';
import type { ZoneLanguage } from '@rezics/composition';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { resolveConditionEntityLabels, searchConditionEntities } from '../search/condition-entity';
import { isZoneSubjectId } from './destinations';

type WorkField = {
  locale: ZoneLanguage;
  workId: string | undefined;
  locked: boolean;
  onSelect: (workId: string) => void;
};

const workType = ['schema:Book'] as const;

/** Resolve a saved ID only when its editor is opened. Never store search presentation in the Zone. */
function WorkLookup({ locale, workId, locked, onSelect }: WorkField) {
  const options = { locale };
  const [choice, setChoice] = useState<EntityPickerSubject>();
  const [resolved, setResolved] = useState<{ id: string; title: string | null }>();
  const picked = choice && choice.id === workId ? choice : undefined;
  const label = picked?.title ?? (resolved?.id === workId ? resolved?.title : undefined);
  useEffect(() => {
    if (picked) return;
    setChoice(undefined);
    setResolved(undefined);
    if (!workId || !isZoneSubjectId(workId)) return;
    const controller = new AbortController();
    const { signal } = controller;
    void resolveConditionEntityLabels([workId], workType, { locale, available: true }, signal).then(
      (result) => {
        if (!signal.aborted) setResolved({ id: workId, title: result.labels[workId]?.label ?? null });
      },
      () => {
        if (!signal.aborted) setResolved({ id: workId, title: null });
      },
    );
    return () => controller.abort();
  }, [workId, locale, picked]);

  return (
    <div className="min-w-0 space-y-2 pt-2">
      {workId && isZoneSubjectId(workId) ? (
        <p role="status" className="text-sm wrap-anywhere" dir="auto">
          {label === undefined
            ? m.candidate_loading({}, options)
            : label
              ? m.book_curate_selected({ title: label }, options)
              : m.book_curate_unavailable({}, options)}
        </p>
      ) : null}
      {!locked && (
        <EntityPicker
          label={m.book_curate_search({}, options)}
          src={coverSrc}
          value={picked ? [picked] : []}
          preserveSelectionOnSearch
          search={async (text, signal) =>
            (
              await searchConditionEntities(text, workType, { locale, available: true, workContext: true }, signal)
            ).filter((item) => item.types[0] === workType[0] && isZoneSubjectId(item.id))
          }
          onValueChange={([work]) => {
            if (!work) return;
            setChoice(work);
            onSelect(work.id);
          }}
        />
      )}
    </div>
  );
}

export function BookEditorialWork(props: WorkField) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure
      label={
        props.locked ? m.subject_work({}, { locale: props.locale }) : m.book_curate_find({}, { locale: props.locale })
      }
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <WorkLookup key={props.locale} {...props} />}
    </NativeDisclosure>
  );
}
