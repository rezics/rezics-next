import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { AdmissionCommand, AdmissionIntent, AdmissionRead, AdmissionResult, AdmissionSource } from './source';

export type AdmissionOwner = {
  realmId: string;
  source: AdmissionSource;
  current: () => boolean;
};

/** Private records stay local to a single mounted reader. No hydration, browser persistence or shared retries. */
export function useAdmissionRead<T>(
  owner: AdmissionOwner,
  address: string | null,
  read: (signal: AbortSignal) => Promise<AdmissionRead<T>>,
) {
  const { realmId, source } = owner;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    realmId: string;
    source: AdmissionSource;
    address: string | null;
    revision: number;
    read: AdmissionRead<T>;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    const commit = (value: AdmissionRead<T>) => {
      if (!controller.signal.aborted && owner.current()) setResult({ realmId, source, address, revision, read: value });
    };
    void nextVisibleRead(controller.signal)
      .then(async () => {
        if (owner.current() && !controller.signal.aborted) commit(await read(controller.signal));
      })
      .catch(() => commit({ kind: 'failed' }));
    return () => controller.abort();
  }, [realmId, source, address, revision]);
  const observed =
    result?.source === source &&
    result.realmId === realmId &&
    result.address === address &&
    result.revision === revision &&
    owner.current()
      ? result.read
      : null;
  return { observed, refresh: () => setRevision((rev) => rev + 1) };
}

type Operation = {
  source: AdmissionSource;
  intent: AdmissionIntent;
  result: AdmissionResult | { kind: 'saving' };
};
export function useAdmissionCommand(
  owner: AdmissionOwner,
  onDecision: (value: AdmissionResult) => void,
  check: (body: AdmissionCommand) => 'waiting' | 'changed' | 'unknown',
) {
  const { source, realmId } = owner;
  const active = useRef<AbortController | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const state =
    operation?.source === source && operation.intent.realmId === realmId && owner.current() ? operation : null;
  const observation = state?.result.kind === 'uncertain' ? check(state.intent.body) : null;
  const locked = state?.result.kind === 'saving' || (!!observation && observation !== 'changed');
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [source, realmId],
  );

  async function run(intent: AdmissionIntent) {
    if (active.current || !owner.current()) return;
    const controller = new AbortController();
    active.current = controller;
    setOperation({ source, intent, result: { kind: 'saving' } });
    let result: AdmissionResult;
    try {
      result = await source.submit(intent, controller.signal);
    } catch {
      result = { kind: 'uncertain' };
    }
    if (controller.signal.aborted || !owner.current()) return;
    active.current = null;
    setOperation({ source, intent, result });
    // The caller observes current standing once, independently of an unavailable receipt.
    onDecision(result);
  }
  return {
    state,
    observation,
    locked,
    send: (body: AdmissionCommand) => {
      if (!locked) void run({ realmId, key: crypto.randomUUID(), body });
    },
    retry: () => {
      if (state?.result.kind === 'uncertain' && observation === 'unknown') void run(state.intent);
    },
    clear: () => {
      if (!active.current) setOperation(null);
    },
  };
}

export function DecisionFeedback({
  command,
  onRefresh,
}: {
  command: ReturnType<typeof useAdmissionCommand>;
  onRefresh: () => void;
}) {
  const kind = command.state?.result.kind;
  if (!kind || kind === 'saved') return null;
  if (kind !== 'uncertain' && kind !== 'saving') return <p role="alert">{m.realm_entry_changed()}</p>;
  if (command.observation === 'changed') return <p role="status">{m.realm_book_label_uncertain()}</p>;
  if (kind === 'saving' || command.observation === 'waiting')
    return <p role="status">{m.realm_membership_loading()}</p>;
  return (
    <div className="space-y-2 text-sm">
      <p role="alert">{m.realm_membership_command_uncertain()}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="ui-control text-start" onClick={command.retry}>
          {m.realm_membership_command_retry()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="ui-control text-start"
          onClick={() => {
            command.clear();
            onRefresh();
          }}
        >
          {m.realm_membership_command_discard()}
        </Button>
      </div>
    </div>
  );
}

export function AdmissionExpiry({ date }: { date: string }) {
  const until = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(date),
  );
  return (
    <time className="inline-block text-sm text-muted-foreground" dateTime={date}>
      {m.realm_entry_expiry({ until })}
    </time>
  );
}
