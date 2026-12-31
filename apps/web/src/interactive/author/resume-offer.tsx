import type { InteractiveTarget } from '@rezics/operations/interactive-post';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { callInteractive } from '../client';
import { InteractiveClient } from '../context';
import { restorableSubmission, resumedSelection, targetKey, type AuthorRestore, type AuthorSelection } from './model';

export function ResumeOffer({
  approvalId,
  writing,
  details,
  earlierRevisionId,
  target,
  subjectId,
  disabled,
  signal,
  restore,
  dismiss,
}: {
  approvalId: string;
  writing: object;
  details: string;
  earlierRevisionId?: string | undefined;
  target: InteractiveTarget;
  subjectId?: string | undefined;
  disabled: boolean;
  signal: AbortSignal;
  restore: (submission: AuthorRestore, selection: AuthorSelection) => boolean;
  dismiss: () => void;
}) {
  const call = useContext(InteractiveClient) ?? callInteractive;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef({ disabled, restore, writing, details });
  latest.current = { disabled, restore, writing, details };
  const binding = targetKey(target);
  useLayoutEffect(() => () => controller.current?.abort(), [approvalId, binding, subjectId, signal]);

  async function recover() {
    if (disabled || loading || signal.aborted) return;
    const next = new AbortController();
    controller.current = next;
    setLoading(true);
    setFailed(false);
    try {
      const result = await call(
        'inspect',
        { role: 'author', approvalId },
        {
          signal: AbortSignal.any([next.signal, signal]),
        },
      );
      if (next.signal.aborted || signal.aborted) return;
      const submission = restorableSubmission(result, target, subjectId, earlierRevisionId);
      if (
        !submission ||
        submission.approvalId !== approvalId ||
        latest.current.disabled ||
        latest.current.writing !== writing ||
        latest.current.details !== details ||
        !latest.current.restore(submission, resumedSelection(submission))
      )
        setFailed(true);
      else dismiss();
    } catch {
      if (!next.signal.aborted && !signal.aborted) setFailed(true);
    } finally {
      if (!next.signal.aborted && !signal.aborted) setLoading(false);
    }
  }

  return (
    <section className="min-w-0 space-y-2 border-s-2 border-primary ps-3 text-sm">
      <p>{earlierRevisionId ? m.interactive_author_earlier() : m.interactive_author_restore_notice()}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={recover} disabled={disabled || loading} className="ui-control">
          {m.interactive_author_restore()}
        </Button>
        <Button type="button" variant="ghost" onClick={dismiss} className="ui-control">
          {m.action_cancel()}
        </Button>
      </div>
      {failed && <p role="alert">{m.interactive_author_unavailable()}</p>}
    </section>
  );
}
