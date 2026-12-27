import { useEffect, useId, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import type { AnswerMode, AnswerPolicyRead } from './answer-policy';
import { realmPublicationControl } from './publication-controls-server';

type Props = {
  placeId: string;
  viewerId: string;
  csrfToken: string;
  isCurrent: () => boolean;
  onSaved?: (mode: AnswerMode) => void;
};

export function AnswerSettings({ placeId, viewerId, csrfToken, isCurrent, onSaved }: Props) {
  const [read, setRead] = useState<AnswerPolicyRead>();
  const [draft, setDraft] = useState<AnswerMode>();
  const [feedback, setFeedback] = useState<'conflict' | 'unknown' | 'saved' | 'denied'>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const refreshing = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const feedbackText = useRef<HTMLParagraphElement>(null);
  const help = useId();
  const global = placeId === PAGE_GLOBAL_CONTEXT;
  useEffect(() => {
    if (read || !isCurrent()) return;
    const controller = new AbortController();
    const { signal } = controller;
    function finish(result: AnswerPolicyRead) {
      if (!signal.aborted && isCurrent()) setRead(result);
    }
    void realmPublicationControl({
      data: { operation: 'read-answer-policy', placeId, viewerId },
      headers: { 'X-CSRF-Token': csrfToken },
      signal,
    }).then(
      (result) => finish(result.operation === 'read-answer-policy' ? result.value : { kind: 'unavailable' }),
      () => finish({ kind: 'unavailable' }),
    );
    return () => controller.abort();
  }, [read, placeId, viewerId, csrfToken, isCurrent]);

  useEffect(() => {
    if (feedback) feedbackText.current?.focus({ preventScroll: true });
  }, [feedback]);

  const policy = read?.kind === 'available' ? read.policy : undefined;
  useEffect(() => {
    if (refreshing.current && policy) {
      refreshing.current = false;
      trigger.current?.focus();
    }
  }, [policy]);
  const changed = draft !== undefined && draft !== policy?.mode;
  async function save() {
    if (!changed || !draft || !policy || inFlight.current || !isCurrent()) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await realmPublicationControl({
        data: {
          operation: 'set-answer-policy',
          placeId,
          viewerId,
          mode: draft,
          expectedRevision: policy.revision,
          key: crypto.randomUUID(),
        },
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!isCurrent()) return;
      const kind = result.operation === 'set-answer-policy' ? result.value.kind : 'unknown';
      if (kind !== 'applied') return setFeedback(kind);
      setDraft(undefined);
      setFeedback('saved');
      setRead(undefined);
      onSaved?.(draft);
    } catch {
      if (isCurrent()) setFeedback('unknown');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!isCurrent() || read?.kind === 'denied' || (!policy && global && !feedback)) return null;
  const blocked = read?.kind === 'unavailable' || (feedback && feedback !== 'saved');
  const label = m.board_answer_setting();
  const editor = (
    <section aria-label={label} className="grid max-w-prose gap-3 py-4 text-sm [overflow-wrap:anywhere]">
      {feedback && (
        <p ref={feedbackText} tabIndex={-1} role="status">
          {feedback === 'saved'
            ? m.board_answer_saved()
            : feedback === 'conflict'
              ? m.board_answer_changed()
              : feedback === 'denied'
                ? m.access_denied()
                : m.board_answer_unavailable()}
        </p>
      )}
      {blocked ? (
        <>
          {read?.kind === 'unavailable' && <p role="status">{m.board_answer_unavailable()}</p>}
          <Button
            type="button"
            className="ui-control w-fit"
            variant="outline"
            onClick={() => {
              refreshing.current = true;
              setFeedback(undefined);
              setRead(undefined);
              setDraft(undefined);
            }}
          >
            {m.board_community_retry()}
          </Button>
        </>
      ) : policy ? (
        <>
          <ChoiceField<AnswerMode>
            wrap
            ref={trigger}
            label={global ? m.board_directory_global() + ' · ' + label : label}
            aria-describedby={help}
            className="max-w-sm"
            items={[
              { value: 'off', label: m.board_answer_off() },
              { value: 'questions', label: m.board_answer_questions() },
              { value: 'discussions', label: m.board_answer_all() },
            ]}
            value={draft ?? policy.mode}
            disabled={busy}
            onValueChange={(mode) => {
              setDraft(mode);
              setFeedback(undefined);
            }}
          />
          <p id={help} className="leading-relaxed text-muted-foreground">
            {m.board_answer_help()}
          </p>
          {changed && (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" className="ui-control" disabled={busy} onClick={() => void save()}>
                {m.board_answer_save()}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={busy}
                onClick={() => {
                  setDraft(undefined);
                  trigger.current?.focus();
                }}
              >
                {m.action_cancel()}
              </Button>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
  return global ? (
    <details className="mb-2 text-sm">
      <summary className="ui-touch-target w-fit cursor-pointer font-medium">{label}</summary>
      {editor}
    </details>
  ) : (
    <div className="mt-4 border-t">{editor}</div>
  );
}
