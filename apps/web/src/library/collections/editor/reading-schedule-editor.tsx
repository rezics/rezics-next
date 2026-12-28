import { checkedPassage, passageDraft, SchedulePassage } from './schedule-passage';
import type { CollectionMember } from '../../reads';
import { clubLabels } from '../club-labels';
import { ClubChallengeEditor } from './club-challenge-editor';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { CalendarDays } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { discussionHref, readingDiscussion } from '../reading-discussion';
import { readingNote, readingTarget, type ReadingTarget } from '../reading-schedule';
import { collectionTextIssue, collectionTextLimits } from './collection-text-input';

export function ReadingScheduleEditor({
  anchor,
  members,
  occurrence,
  note,
  disabled,
  onChange,
}: {
  anchor: string;
  members: readonly CollectionMember[];
  occurrence: string;
  note: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<ReadingTarget>();
  const [citation, setCitation] = useState(() => passageDraft());
  const [link, setLink] = useState('');
  const [open, setOpen] = useState(false);
  const saved = readingTarget(note);
  const label = m.collection_lists_reading_schedule();
  const discussion = link.trim() ? readingDiscussion(link, window.location.origin) : undefined;
  const passage = checkedPassage(citation);
  const invalidLink = !!link.trim() && !discussion;
  const invalid = invalidLink || passage === null || !!(draft?.challenge && !draft.challenge.members.includes(anchor));
  const value =
    draft &&
    readingNote({
      ...(passage ? { passage } : {}),
      ...(draft.challenge ? { challenge: draft.challenge } : {}),
      chapter: draft.chapter.trim(),
      day: draft.day,
      prompt: draft.prompt,
      ...(discussion ? { discussion } : {}),
    });
  const issue = value && collectionTextIssue('note', value);
  function apply(next: string) {
    onChange(next);
    setOpen(false);
  }
  return (
    <>
      <Button
        type="button"
        ref={opener}
        className="ui-control px-1"
        variant="ghost"
        aria-label={`${label}: ${occurrence}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={draft ? id : undefined}
        disabled={disabled}
        onClick={() => {
          setCitation(passageDraft(saved?.passage));
          setLink(saved?.discussion ? discussionHref(saved.discussion, getLocale()) : '');
          setDraft(saved ?? { day: '', chapter: '', prompt: note ?? '' });
          setOpen(true);
        }}
      >
        <CalendarDays aria-hidden />
        {label}
      </Button>
      {draft && (
        <ResponsiveDialog
          id={id}
          open={open}
          onOpenChange={setOpen}
          onOpenChangeComplete={(visible) => {
            if (!visible) setDraft(undefined);
          }}
          title={label}
          description={occurrence}
          closeLabel={m.library_collection_cancel()}
          finalFocus={() => opener.current ?? false}
        >
          <form
            method="post"
            className="min-w-0 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (!disabled && !invalid && !issue && value && readingTarget(value)) apply(value);
            }}
          >
            <div className="grid min-w-0 gap-3 sm:grid-cols-[1fr_auto]">
              <Field>
                <FieldLabel htmlFor={id + '-chapter'}>{m.collection_lists_reading_chapter()}</FieldLabel>
                <Input
                  id={id + '-chapter'}
                  required
                  pattern=".*\S.*"
                  value={draft.chapter}
                  onChange={(event) => setDraft({ ...draft, chapter: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={id + '-day'}>{m.collection_lists_reading_date()}</FieldLabel>
                <Input
                  id={id + '-day'}
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  required
                  value={draft.day}
                  onChange={(event) => setDraft({ ...draft, day: event.target.value })}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={id + '-discussion'}>{m.collection_lists_agenda_link()}</FieldLabel>
              <Input
                id={id + '-discussion'}
                inputMode="url"
                dir="ltr"
                autoComplete="off"
                maxLength={8192}
                aria-invalid={invalidLink}
                aria-describedby={id + '-hint'}
                value={link}
                onChange={(event) => setLink(event.target.value)}
              />
              <p
                id={id + '-hint'}
                className={invalidLink ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
              >
                {invalidLink ? m.collection_lists_agenda_invalid() : m.collection_lists_agenda_audience()}
              </p>
            </Field>
            {discussion && <p className="text-sm text-muted-foreground">{clubLabels().different}</p>}
            <SchedulePassage draft={citation} change={setCitation} />
            {draft.challenge && !draft.challenge.members.includes(anchor) && <p role="alert">{clubLabels().changed}</p>}
            <ClubChallengeEditor
              anchor={anchor}
              members={members}
              rule={draft.challenge}
              change={(challenge) => {
                const { challenge: _previous, ...rest } = draft;
                setDraft(challenge ? { ...rest, challenge } : rest);
              }}
            />
            <Field>
              <FieldLabel htmlFor={id + '-prompt'}>{m.collection_lists_reading_prompt()}</FieldLabel>
              <Textarea
                className="max-h-32 overflow-y-auto"
                id={id + '-prompt'}
                value={draft.prompt}
                onChange={(event) => setDraft({ ...draft, prompt: event.target.value })}
              />
              <p className="text-sm text-muted-foreground">{m.collection_lists_reading_scope()}</p>
              {issue && (
                <p role="alert" className="text-sm text-destructive">
                  {issue === 'nul'
                    ? m.library_collection_text_input_nul()
                    : m.library_copy_editor_character_count({
                        count: String(Array.from(value ?? '').length),
                        limit: String(collectionTextLimits.note),
                      })}
                </p>
              )}
            </Field>
            {saved && (
              <Button
                variant="link"
                type="button"
                className="ui-control h-auto max-w-full px-0 text-start whitespace-normal"
                disabled={disabled || !!collectionTextIssue('note', draft.prompt)}
                onClick={() => apply(draft.prompt)}
              >
                {m.collection_lists_reading_remove()}
              </Button>
            )}
            <div className="flex justify-end gap-2">
              <Button type="submit" className="ui-control" disabled={disabled || invalid || !!issue}>
                {m.search_apply()}
              </Button>
            </div>
          </form>
        </ResponsiveDialog>
      )}
    </>
  );
}
