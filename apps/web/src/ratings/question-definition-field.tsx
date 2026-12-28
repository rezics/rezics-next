import { useId } from 'react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { questionTextLimit } from './question-text-limit';

export function DefinitionTextField({
  field,
  personal = false,
  value,
  disabled,
  onChange,
}: {
  field: 'meaning' | 'label';
  personal?: boolean;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
}) {
  const id = useId();
  const limit = questionTextLimit(field);
  const length = [...value].length;
  const caption = field === 'label';
  const props = {
    id,
    value,
    disabled,
    required: true,
    dir: 'auto',
    maxLength: limit * 2,
    'aria-describedby': `${id}-hint ${id}-count`,
    'aria-invalid': length > limit || undefined,
  };
  return (
    <Field className="min-w-0 gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <FieldLabel htmlFor={id}>
          {personal
            ? caption
              ? m.rating_personal_label()
              : m.rating_personal_meaning()
            : caption
              ? m.rw_governance_caption()
              : m.realm_question_management_meaning()}
        </FieldLabel>
        <span
          id={`${id}-count`}
          className={`text-xs tabular-nums ${length > limit ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {m.library_copy_editor_character_count({ count: String(length), limit: String(limit) })}
        </span>
      </div>
      {caption ? (
        <Input {...props} onChange={(event) => onChange(event.currentTarget.value)} />
      ) : (
        <Textarea {...props} rows={4} className="max-h-64" onChange={(event) => onChange(event.currentTarget.value)} />
      )}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {caption
          ? personal
            ? m.rating_personal_reuse()
            : m.realm_question_caption_display()
          : m.realm_question_meaning_hint()}
      </p>
    </Field>
  );
}
