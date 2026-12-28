import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { useEffect, useState } from 'react';
import type { ZoneLanguage } from '@rezics/composition';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { mapPicker } from '../search/picker-suggestions';
import { resolveConditionEntityLabels, conditionEntityPicker } from '../search/condition-entity';
import { isZoneSubjectId } from './destinations';

type WorkField = {
  locale: ZoneLanguage;
  workId: string | undefined;
  locked: boolean;
  disabled?: boolean | undefined;
  onSelect: (workId: string) => void;
};

const workType = ['schema:Book'] as const;

/** Resolve a saved ID only when its editor is opened. Never store search presentation in the Zone. */
export function BookEditorialWork({ locale, workId, locked, onSelect, disabled }: WorkField) {
  const [changing, setChanging] = useState(false);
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

  const selected = workId && isZoneSubjectId(workId) ? workId : undefined;
  const picker = (
    <EntityPicker
      label={m.book_curate_search({}, options)}
      src={coverSrc}
      value={[]}
      search={mapPicker(conditionEntityPicker(workType, { locale, available: true, workContext: true }), (items) =>
        items.filter((item) => item.types[0] === workType[0] && isZoneSubjectId(item.id)),
      )}
      onValueChange={([work]) => {
        if (!work) return;
        setChanging(false);
        setChoice(work);
        onSelect(work.id);
      }}
    />
  );
  return (
    <div className="min-w-0 space-y-2">
      {selected && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="min-w-0 grow wrap-anywhere">
            <p className="text-sm font-medium">{m.subject_work({}, options)}</p>
            <p role="status">
              {label === undefined ? (
                m.candidate_loading({}, options)
              ) : label ? (
                <bdi>{label}</bdi>
              ) : (
                <>
                  {m.book_curate_unavailable({}, options)}{' '}
                  <ResourceIdentifier value={selected} label={m.subject_work({}, options)} locale={locale} />
                </>
              )}
            </p>
          </div>
          {!locked && !disabled && (
            <Dialog open={changing} onOpenChange={setChanging}>
              <DialogTrigger render={<Button type="button" variant="outline" className="ui-control" />}>
                {m.catalogue_terms_action({}, options)}
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>{m.subject_work({}, options)}</DialogTitle>
                {picker}
              </DialogContent>
            </Dialog>
          )}
          {locked && <p className="basis-full text-sm text-muted-foreground">{m.book_curate_locked({}, options)}</p>}
        </div>
      )}
      {!disabled && !locked && !selected && picker}
    </div>
  );
}
