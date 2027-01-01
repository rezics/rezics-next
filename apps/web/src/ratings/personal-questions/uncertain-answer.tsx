import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import type { PersonalQuestion, QuestionResult } from './actions';

/** Only the sealed original action can settle delivery. Never derive its outcome from a score or tombstone. */
export function UncertainPersonalAnswer({
  current,
  read,
  denied,
  retry,
  label,
  ref,
  deferRead,
}: {
  current: () => boolean;
  read: (signal: AbortSignal) => Promise<QuestionResult>;
  denied: () => void;
  retry: () => void;
  label: string;
  ref?: Ref<HTMLButtonElement>;
  deferRead?: boolean | undefined;
}) {
  const [value, setValue] = useState<PersonalQuestion | null>();
  const pending = !deferRead && value === undefined;
  const controller = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => controller.current?.abort(), []);
  useVisibleRead(controller, pending ? 0 : null, () => {
    if (!current()) return;
    const active = new AbortController();
    controller.current = active;
    const live = () => !active.signal.aborted && current();
    void read(active.signal).then(
      (result) => {
        if (!live()) return;
        if (result.kind === 'denied') return denied();
        setValue(result.kind === 'page' ? (result.page.questions[0] ?? null) : null);
      },
      () => {
        if (live()) setValue(null);
      },
    );
  });
  const score = value?.answer?.units;
  return (
    <>
      <div role="status" className="space-y-1 text-sm">
        {pending && m.subject_rating_control_reading()}
        {value === null && m.subject_rating_control_read_failed()}
        {value && (
          <>
            <p>
              {score == null
                ? m.subject_rating_control_current_clear()
                : m.subject_rating_control_current_save({ score: String(score), max: '10' })}
            </p>
            {value.lifecycle.state === 'retired' && <p>{m.rating_personal_retired_detail()}</p>}
            <p className="text-muted-foreground">{m.subject_rating_control_read_separate()}</p>
          </>
        )}
      </div>
      <Button
        type="button"
        className="ui-control"
        ref={ref}
        disabled={pending}
        focusableWhenDisabled
        onClick={() => {
          if (!pending && current()) retry();
        }}
      >
        {label}
      </Button>
    </>
  );
}
