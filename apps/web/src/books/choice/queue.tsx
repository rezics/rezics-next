import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { shelfBooksHref } from '../../library/reading-shelf/contract';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { choiceCopy } from './copy';
import type { AddChoice, ChoicePort } from './port';

type Change =
  | { kind: 'review' | 'lost' | 'saving'; choice: AddChoice }
  | { kind: 'loading' | 'changed' | 'saved' | 'failed' };

export function QueueAction({ port, subjectId, title }: { port: ChoicePort; subjectId: string; title: string }) {
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const [state, setState] = useState<Change>();
  const task = useRef<AbortController | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  useLayoutEffect(() => () => task.current?.abort(), []);
  useLayoutEffect(() => {
    if (state?.kind === 'review') confirm.current?.focus();
  }, [state?.kind]);
  if (!port.add || !port.readQueue) return null;
  async function review() {
    if (!port.readQueue || !port.current() || task.current || saving.current) return;
    const controller = new AbortController();
    task.current = controller;
    setState({ kind: 'loading' });
    try {
      const revision = await port.readQueue(controller.signal);
      if (!port.current() || controller.signal.aborted) return;
      setState(
        revision === null
          ? { kind: 'changed' }
          : { kind: 'review', choice: { subjectId, revision, idempotencyKey: crypto.randomUUID() } },
      );
    } catch {
      if (!controller.signal.aborted && port.current()) setState({ kind: 'failed' });
    } finally {
      if (task.current === controller) task.current = null;
    }
  }
  async function apply(choice: AddChoice) {
    if (!port.add || !port.current() || saving.current) return;
    saving.current = true;
    setState({ kind: 'saving', choice });
    try {
      const result = await port.add(choice).catch(() => 'unknown' as const);
      if (port.current()) setState(result === 'unknown' ? { kind: 'lost', choice } : { kind: result });
    } finally {
      saving.current = false;
    }
  }
  function cancel() {
    task.current?.abort();
    task.current = null;
    setState(undefined);
    requestAnimationFrame(() => opener.current?.focus());
  }
  const button = 'ui-touch-target h-auto min-w-0 max-w-full whitespace-normal py-1.5 text-start';
  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && (state?.kind === 'loading' || state?.kind === 'review')) {
          event.stopPropagation();
          event.preventDefault();
          cancel();
        }
      }}
    >
      {(!state || state.kind === 'failed' || state.kind === 'changed') && (
        <>
          <Button
            ref={opener}
            type="button"
            variant="outline"
            size="sm"
            className={button}
            onClick={() => void review()}
          >
            {m.library_books_add()}
          </Button>
          {state && <p role="alert">{state.kind === 'failed' ? copy.failed : copy.changed}</p>}
        </>
      )}
      {(state?.kind === 'loading' || state?.kind === 'saving') && <p role="status">{m.candidate_loading()}</p>}
      {state?.kind === 'review' && (
        <Button ref={confirm} type="button" className={button} onClick={() => void apply(state.choice)}>
          <span>
            {copy.confirm} · <bdi>{title}</bdi>
          </span>
        </Button>
      )}
      {(state?.kind === 'loading' || state?.kind === 'review') && (
        <Button type="button" variant="ghost" className={button} onClick={cancel}>
          {m.action_cancel()}
        </Button>
      )}
      {state?.kind === 'lost' && (
        <>
          <p role="alert">{copy.lost}</p>
          <Button type="button" className={button} variant="outline" onClick={() => void apply(state.choice)}>
            {copy.retry}
          </Button>
        </>
      )}
      {state?.kind === 'saved' && <p role="status">{copy.saved}</p>}
      {(state?.kind === 'saved' || state?.kind === 'lost' || state?.kind === 'changed') && (
        <a
          className="ui-touch-target inline-flex items-center underline"
          href={shelfBooksHref(locale, { view: 'next' })}
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.library_books_next()}
        </a>
      )}
    </div>
  );
}
