import { useId } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { CheckpointView } from './checkpoint-api';

export type DeviceCheckpointChoice = 'device' | 'server';

/** Reveal a position on selection and leave its confirmation to a separate action. */
export function DeviceCheckpointReview({
  locale,
  chapterTitle,
  server,
  choice,
  deviceLocated,
  blocked,
  choose,
  save,
  keep,
}: {
  locale: Locale;
  chapterTitle: string;
  server: CheckpointView;
  choice: DeviceCheckpointChoice | null;
  deviceLocated: boolean;
  blocked: boolean;
  choose: (value: DeviceCheckpointChoice) => void;
  save: () => void;
  keep: (() => void) | undefined;
}) {
  const name = useId();
  const options = { locale };
  const savedTitle =
    server.state === 'none'
      ? m.book_reader_checkpoint_none({}, options)
      : server.resume.availability === 'available'
        ? server.resume.title
        : m.book_reader_checkpoint_withheld({}, options);

  return (
    <fieldset disabled={blocked} className="grid min-w-0 gap-2 border-b px-2 py-2">
      <legend className="text-sm font-medium">{m.book_reader_progress_review({}, options)}</legend>
      <label className="flex min-w-0 items-start gap-2 rounded-md border p-2 text-sm [overflow-wrap:anywhere]">
        <input
          type="radio"
          name={name}
          checked={choice === 'device'}
          disabled={!deviceLocated}
          onChange={() => choose('device')}
        />
        <span className="grid min-w-0 gap-1">
          <span className="font-medium">{m.editor_preferences_device({}, options)}</span>
          <bdi>{chapterTitle}</bdi>
          {!deviceLocated ? <span>{m.book_reader_checkpoint_unavailable({}, options)}</span> : null}
        </span>
      </label>
      <label className="flex min-w-0 items-start gap-2 rounded-md border p-2 text-sm [overflow-wrap:anywhere]">
        <input type="radio" name={name} checked={choice === 'server'} onChange={() => choose('server')} />
        <span className="grid min-w-0 gap-1">
          <span className="font-medium">{m.editor_preferences_account({}, options)}</span>
          <bdi>{savedTitle}</bdi>
        </span>
      </label>
      {choice === 'server' ? (
        <Button type="button" className="min-h-11 w-fit max-w-full whitespace-normal" disabled={!keep} onClick={keep}>
          {m.catalogue_terms_keep_current({}, options)}
        </Button>
      ) : (
        <Button
          type="button"
          className="min-h-11 w-fit max-w-full whitespace-normal"
          disabled={choice !== 'device' || !deviceLocated}
          onClick={save}
        >
          {m.book_reader_checkpoint_save({}, options)}
        </Button>
      )}
    </fieldset>
  );
}
