import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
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
  const attempted = useRef<{ mode: AnswerMode; expectedRevision: number; key: string } | null>(null);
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
    async function load() {
      if (document.visibilityState === 'hidden' || navigator.onLine === false) await nextVisibleRead(signal);
      if (signal.aborted || !isCurrent()) return;
      const result = await realmPublicationControl({
        data: { operation: 'read-answer-policy', placeId, viewerId },
        headers: { 'X-CSRF-Token': csrfToken },
        signal,
      });
      finish(result.operation === 'read-answer-policy' ? result.value : { kind: 'unavailable' });
    }
    void load().catch(() => finish({ kind: 'unavailable' }));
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
    if (
      !attempted.current ||
      attempted.current.mode !== draft ||
      attempted.current.expectedRevision !== policy.revision
    )
      attempted.current = { mode: draft, expectedRevision: policy.revision, key: crypto.randomUUID() };
    try {
      const result = await realmPublicationControl({
        data: {
          operation: 'set-answer-policy',
          placeId,
          viewerId,
          ...attempted.current,
        },
        headers: { 'X-CSRF-Token': csrfToken },
      });
      if (!isCurrent()) return;
      const kind = result.operation === 'set-answer-policy' ? result.value.kind : 'unknown';
      if (kind !== 'unknown') attempted.current = null;
      setRead(kind === 'denied' ? { kind: 'denied' } : undefined);
      if (kind !== 'applied') return setFeedback(kind);
      setDraft(undefined);
      setFeedback('saved');
      onSaved?.(draft);
    } catch {
      if (isCurrent()) {
        setFeedback('unknown');
        setRead(undefined);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!isCurrent() || (!policy && global && !feedback)) return null;
  if (read?.kind === 'denied') return feedback ? <p role="alert">{m.access_denied()}</p> : null;
  const blocked = read?.kind === 'unavailable';
  const modes = { off: m.board_answer_off(), questions: m.board_answer_questions(), discussions: m.board_answer_all() };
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
                : m.board_answer_unknown()}
        </p>
      )}
      {!read && feedback && <p role="status">{m.rw_realm_checking()}</p>}
      {policy && (feedback === 'conflict' || feedback === 'unknown') && (
        <p role="status">
          {m.access_review_current()} · {modes[policy.mode]}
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
              setRead(undefined);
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
              { value: 'off', label: modes.off },
              { value: 'questions', label: modes.questions },
              { value: 'discussions', label: modes.discussions },
            ]}
            value={draft ?? policy.mode}
            disabled={busy}
            onValueChange={(mode) => {
              attempted.current = null;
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
                  attempted.current = null;
                  setDraft(undefined);
                  setFeedback(undefined);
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
    <NativeDisclosure label={label} className="mb-2">
      {editor}
    </NativeDisclosure>
  ) : (
    <div className="mt-4 border-t">{editor}</div>
  );
}
