import { readingPassage, type ReadingPassage } from '@rezics/operations/resource';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId } from 'react';
import { pastedChapter } from '../../../books/reader/address';
import { m } from '../../../paraglide/messages.js';
import { LibraryDisclosureSummary } from '../../disclosure-summary';

export function passageDraft(source?: ReadingPassage) {
  return {
    link: source?.href ?? '',
    position: source ? String(source.index) : '',
    total: source ? String(source.total) : '',
  };
}
type Draft = ReturnType<typeof passageDraft>;

export function checkedPassage({ link, position, total }: Draft) {
  if (!link.trim() && !position && !total) return;
  const href = pastedChapter(link, window.location.origin);
  return (href && readingPassage(position + '/' + total + '@' + href)) || null;
}

export function SchedulePassage({ draft, change }: { draft: Draft; change: (value: Draft) => void }) {
  const id = useId();
  const invalid = checkedPassage(draft) === null;
  return (
    <details open={!!draft.link || invalid} className="min-w-0 space-y-2 text-sm">
      <LibraryDisclosureSummary className="font-medium">{m.library_pair_position()}</LibraryDisclosureSummary>
      <Field>
        <FieldLabel htmlFor={id}>{m.knowledge_chapter_insert()}</FieldLabel>
        <Input
          id={id}
          dir="ltr"
          value={draft.link}
          maxLength={1200}
          inputMode="url"
          autoComplete="off"
          onChange={(event) => change({ ...draft, link: event.target.value })}
        />
        <p className="text-muted-foreground">{m.knowledge_chapter_scope()}</p>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        {(['position', 'total'] as const).map((key) => (
          <Field key={key}>
            <FieldLabel htmlFor={id + key}>
              {key === 'position' ? m.library_pair_position() : m.library_entry_reading_total()}
            </FieldLabel>
            <Input
              id={id + key}
              inputMode="numeric"
              maxLength={7}
              value={draft[key]}
              autoComplete="off"
              onChange={(event) => change({ ...draft, [key]: event.target.value.trim() })}
            />
          </Field>
        ))}
      </div>
      {invalid && (
        <p role="status" className="text-destructive">
          {m.book_reader_bookmarks_position_unavailable()}
        </p>
      )}
    </details>
  );
}
