import { useCallback, useEffect, useRef, useState } from 'react';
import { contextFailureFollowup, parseCommand, type Command, type MutationResult } from './model';
import { useContextCurrent } from './lifetime';

/** Visit-local intent. No permission, name or pending request survives an actor/route remount. */
export function useContextIntent(send: (command: Command) => Promise<MutationResult>, reload: () => Promise<unknown>) {
  const current = useContextCurrent();
  const [pending, setPending] = useState<Command | null>(null);
  const [result, setResult] = useState<MutationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const running = useRef(false);
  const generation = useRef(0);
  const offered = generation.current;
  const mounted = useRef(true);
  const retired = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const active = useCallback(() => mounted.current && !retired.current && current(), [current]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (result && active()) feedback.current?.focus();
  }, [result, active]);
  async function submit(input: unknown) {
    if (!active() || running.current || offered !== generation.current || (pending && input !== pending)) return;
    let command: Command;
    try {
      command = pending ?? parseCommand(input);
    } catch {
      setReviewed(true);
      setResult({ kind: 'invalid' });
      return;
    }
    generation.current++;
    running.current = true;
    setPending(command);
    setBusy(true);
    setReviewed(false);
    setResult(null);
    let next: MutationResult;
    try {
      next = await send(command);
    } catch {
      next = { kind: 'unknown' };
    }
    if (!active()) return;
    if (next.kind === 'confirmed') setPending(null);
    else {
      const { uncertain, recheck } = contextFailureFollowup(command.operation, next.kind);
      if (!uncertain) setPending(null);
      else if (next.kind !== 'unknown') next = { kind: 'unknown' };
      if (recheck) await readCurrent();
      if (!active()) return;
    }
    running.current = false;
    setResult(next);
    setBusy(false);
  }
  async function readCurrent() {
    try {
      await reload();
      if (active()) setReviewed(true);
    } catch {
      // The read owns its error. Never reveal a cached payload after an unsuccessful admission.
      if (active()) setReviewed(false);
    }
  }
  async function refresh() {
    if (!active() || running.current || offered !== generation.current) return;
    generation.current++;
    running.current = true;
    setBusy(true);
    await readCurrent();
    if (active()) {
      running.current = false;
      setBusy(false);
    }
  }
  function retire() {
    if (retired.current) return;
    retired.current = true;
    setPending(null);
    setResult(null);
    setBusy(false);
    setReviewed(false);
  }
  return { pending, result, busy, reviewed, feedback, submit, refresh, retire };
}
