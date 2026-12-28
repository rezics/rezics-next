import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Label } from '@rezics/ui/shadcn/label';
import { useId, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { mapPicker } from '../search/picker-suggestions';
import { searchContentSubjects } from './content-subject-search';
import { discussionSubjectLimit } from './publication-scope';
import { useThreadCreationVisit } from './thread-creation-lifetime';

type Selection = {
  inputId: string;
  value: readonly EntityPickerSubject[];
  onValueChange: (items: EntityPickerSubject[]) => void;
  disabled?: boolean;
  requiredSubjectId?: string;
};

export function DiscussionSubjects({ searchScope, ...props }: Selection & { searchScope: string }) {
  return <DiscussionSubjectsVisit key={searchScope} {...props} />;
}

function DiscussionSubjectsVisit({ inputId, value, onValueChange, disabled = false, requiredSubjectId }: Selection) {
  const countId = useId();
  const [overLimit, setOverLimit] = useState(false);
  const visit = useThreadCreationVisit();
  const limit = discussionSubjectLimit - (requiredSubjectId ? 1 : 0);

  function choose(items: EntityPickerSubject[]) {
    if (disabled || !visit.isEditable()) return;
    if (items.length > limit) {
      setOverLimit(true);
      return;
    }
    setOverLimit(false);
    onValueChange(items);
  }

  return (
    <section className="min-w-0 space-y-3" aria-label={m.thread_discussion_subjects()} aria-describedby={countId}>
      <Label htmlFor={inputId}>{m.thread_discussion_subjects()}</Label>
      <p id={countId} role="status" className="text-sm text-muted-foreground empty:hidden">
        {value.length ? m.thread_discussion_subject_count({ count: value.length, limit }) : null}
      </p>
      <EntityPicker
        inputId={inputId}
        multiple
        label={m.thread_discussion_subjects()}
        search={
          requiredSubjectId
            ? mapPicker(searchContentSubjects, (items) => items.filter(({ id }) => id !== requiredSubjectId))
            : searchContentSubjects
        }
        src={coverSrc}
        value={value}
        disabled={disabled}
        onValueChange={choose}
      />
      {overLimit && value.length === limit ? (
        <p role="alert" className="text-sm text-destructive">
          {m.thread_discussion_subject_limit({ limit })}
        </p>
      ) : null}
    </section>
  );
}
