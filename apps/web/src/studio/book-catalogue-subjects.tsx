import { searchSubjectChoices } from '../subject/choice-search';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldTitle } from '@rezics/ui/shadcn/field';
import { useId, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { contentSubjectPreset } from '../threads/content-subject-search';

const subjectLimit = 128;

export function BookCatalogueSubjects({
  subjectIds,
  disabled,
  save,
}: {
  subjectIds: readonly string[];
  disabled: boolean;
  save(subjectIds: readonly string[]): Promise<boolean>;
}) {
  const labelId = useId();
  const options = { locale: getLocale() };
  const label = m.own_drafts_subjects({}, options);
  const [knownSubjects, setKnownSubjects] = useState<ReadonlyMap<string, EntityPickerSubject>>(() => new Map());
  const [draft, setDraft] = useState<readonly EntityPickerSubject[] | null>(null);
  const [overLimit, setOverLimit] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const selected =
    draft ??
    subjectIds.map(
      (id, index) =>
        knownSubjects.get(id) ??
        contentSubjectPreset(
          id,
          m.arc_author_subject_number({ number: (index + 1).toLocaleString(options.locale) }, options),
        ),
    );
  const selectedIds = selected.map((subject) => subject.id);
  const changed = selectedIds.length !== subjectIds.length || selectedIds.some((id, index) => id !== subjectIds[index]);

  function choose(subjects: EntityPickerSubject[]) {
    if (disabled || submitting.current) return;
    setOverLimit(subjects.length > subjectLimit);
    if (subjects.length <= subjectLimit) setDraft(subjects);
  }

  async function submit() {
    if (disabled || submitting.current || !changed) return;
    submitting.current = true;
    setSaving(true);
    try {
      if (await save(selectedIds).catch(() => false)) {
        setKnownSubjects(new Map(selected.map((subject) => [subject.id, subject])));
        setDraft(null);
        setOverLimit(false);
      }
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <Field className="min-w-0" aria-labelledby={labelId} aria-busy={saving}>
      <FieldTitle id={labelId}>{label}</FieldTitle>
      <EntityPicker
        multiple
        label={label}
        search={searchSubjectChoices}
        src={coverSrc}
        value={selected}
        disabled={disabled || saving}
        onValueChange={choose}
      />
      {overLimit ? (
        <p role="alert" className="text-sm text-destructive">
          {m.thread_discussion_subject_limit({ limit: subjectLimit }, options)}
        </p>
      ) : null}
      {changed || saving ? (
        <div className="studio-action-row">
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={disabled || saving}
            onClick={() => void submit()}
          >
            {saving ? m.studio_workspace_saving({}, options) : m.studio_book_catalogue_subjects_save({}, options)}
          </Button>
          <Button
            className="ui-control"
            type="button"
            variant="ghost"
            disabled={disabled || saving}
            onClick={() => {
              setDraft(null);
              setOverLimit(false);
            }}
          >
            {m.action_cancel({}, options)}
          </Button>
        </div>
      ) : null}
    </Field>
  );
}
