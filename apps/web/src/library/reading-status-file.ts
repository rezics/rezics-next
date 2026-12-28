import type { LibraryStateChoice } from './profiles';
import type { SubjectSlotEntry } from './subject-slot-contract';
import type { SubjectReference } from './subject-ref';

function validText(value: string, limit: number) {
  return (
    typeof value === 'string' &&
    !!value.trim() &&
    value.length <= limit &&
    !/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)
  );
}

// An editable reader statement, without a native command, historical pin or account binding.
// Always project individual fields. The native Entry can contain other private facts.
export function readingStatusFile(
  subject: SubjectReference,
  entry: SubjectSlotEntry,
  choices: readonly LibraryStateChoice[],
) {
  if (
    (subject.type !== 'schema:Book' && subject.type !== 'bf:Instance') ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(subject.id) ||
    entry.subjectId !== subject.id ||
    !validText(subject.label, 1024) ||
    !validText(entry.state, 128)
  )
    return null;
  const matches = choices.filter((choice) => choice.id === entry.state);
  const label = matches.length === 1 ? matches[0]?.label : null;
  if (
    !label ||
    !validText(label.text, 256) ||
    typeof label.lang !== 'string' ||
    label.lang.length > 64 ||
    !/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/u.test(label.lang)
  )
    return null;
  const record = {
    format: 'rezics-reading-status',
    version: 1,
    subject_id: subject.id,
    subject_type: subject.type,
    title: subject.label,
    state: entry.state,
    state_label: label.text,
    language: label.lang,
  };
  const json = JSON.stringify(record, null, 2) + '\n';
  if (new TextEncoder().encode(json).byteLength > 16_384) return null;
  return { record, json };
}
