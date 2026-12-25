import { useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { browserObservation, readerSessionSource } from '../../reader/lifetime';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReactionCommandRecovery } from '../../threads/contract/reaction-recovery';

type Command = Parameters<ReactionCommandRecovery['start']>[0];
type Retained = Readonly<{
  command: Command;
  occurrence: string;
  href: string;
  phase: 'pending' | 'uncertain';
}>;

/** Home owns unresolved commands independently of the advice displayed by any later page. */
function createRecovery() {
  let entries: readonly Retained[] = [];
  const listeners = new Set<() => void>();
  const acceptedListeners = new Set<(reader: string, occurrence: string) => void>();
  const publish = (next: readonly Retained[]) => {
    entries = next;
    for (const listener of listeners) listener();
  };
  const finish = (key: string) => {
    const entry = entries.find((item) => item.command.key === key);
    if (entry) publish(entries.filter((item) => item.command.key !== key));
    return entry;
  };
  const accept = (key: string) => {
    const entry = finish(key);
    if (entry) for (const listener of acceptedListeners) listener(entry.command.reader, entry.occurrence);
  };
  return {
    snapshot: () => entries,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onAccepted(listener: (reader: string, occurrence: string) => void) {
      acceptedListeners.add(listener);
      return () => {
        acceptedListeners.delete(listener);
      };
    },
    port(occurrence: string, href: string): ReactionCommandRecovery {
      return {
        start(command) {
          publish([...entries, { command, occurrence, href, phase: 'pending' }]);
        },
        uncertain(key) {
          publish(entries.map((entry) => (entry.command.key === key ? { ...entry, phase: 'uncertain' } : entry)));
        },
        accepted: accept,
      };
    },
    discard: finish,
    async retry(entry: Retained) {
      if (!entries.includes(entry) || entry.phase !== 'uncertain') return false;
      publish(entries.map((candidate) => (candidate === entry ? { ...candidate, phase: 'pending' } : candidate)));
      let accepted = false;
      try {
        accepted = (await entry.command.retry()).ok;
      } catch {
        // A second lost acknowledgement retains exactly the same command.
      }
      if (accepted) accept(entry.command.key);
      else
        publish(
          entries.map((candidate) =>
            candidate.command.key === entry.command.key ? { ...candidate, phase: 'uncertain' } : candidate,
          ),
        );
      return accepted;
    },
  };
}

const recoveries = new WeakMap<QueryClient, ReturnType<typeof createRecovery>>();
const noSubscribe = () => () => {};
const noSnapshot = () => undefined;

/** Retain the original intent through Home remounts within the existing browser QueryClient. */
export function useHomeReactionRecovery(onRefresh?: ((occurrence: string) => void) | undefined) {
  const client = useContext(QueryClientContext);
  const recovery = useMemo(() => {
    if (!client) return createRecovery();
    let existing = recoveries.get(client);
    if (!existing) {
      existing = createRecovery();
      recoveries.set(client, existing);
    }
    return existing;
  }, [client]);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const entries = useSyncExternalStore(recovery.subscribe, recovery.snapshot, recovery.snapshot);
  const observation = useMemo(() => (client ? browserObservation(client) : undefined), [client]);
  const source = readerSessionSource(client);
  useSyncExternalStore(
    observation?.subscribe ?? noSubscribe,
    observation?.getSnapshot ?? noSnapshot,
    observation?.getServerSnapshot ?? noSnapshot,
  );
  const currentSession = useCallback(() => {
    const browser = observation?.getSnapshot();
    const session = source.read();
    return browser?.state === 'signed-in' &&
      session?.state === 'signed-in' &&
      browser.observation.subject === session.subject
      ? session
      : null;
  }, [observation, source]);
  useEffect(
    () =>
      recovery.onAccepted((reader, occurrence) => {
        if (reader === currentSession()?.subject) refresh.current?.(occurrence);
      }),
    [recovery, currentSession],
  );
  const reader = currentSession()?.subject;
  const visible = entries.filter(({ command }) => command.reader === reader);
  const canReview = (command: Command) => currentSession()?.subject === command.reader;
  const canRetry = (command: Command) => {
    const session = currentSession();
    return !!session && session.subject === command.reader && session.csrfToken === command.credential;
  };
  return {
    recovery,
    entries: visible,
    canReview,
    canRetry,
    pending: (occurrence: string) => visible.some((entry) => entry.occurrence === occurrence),
  };
}

export function HomeReactionRecovery({
  scope,
  locale,
  onRefresh,
}: {
  scope: ReturnType<typeof useHomeReactionRecovery>;
  locale: string;
  onRefresh?: ((occurrence: string) => void) | undefined;
}) {
  const options = { locale: locale as Locale };
  return scope.entries.length ? (
    <section
      aria-label={m.reaction_reactions({}, options)}
      className="divide-y divide-border"
      data-slot="home-reaction-recovery"
    >
      {scope.entries.map((entry) => (
        <div
          key={entry.command.key}
          data-reaction-occurrence={scope.canRetry(entry.command) ? entry.occurrence : undefined}
          aria-busy={entry.phase === 'pending'}
          className="flex flex-wrap items-center gap-2 py-3"
        >
          <p role="status" className="basis-full text-sm">
            {entry.phase === 'pending' ? m.reaction_pending({}, options) : m.reaction_uncertain({}, options)}
          </p>
          {scope.canRetry(entry.command) ? (
            <a href={entry.href} className="text-sm underline underline-offset-4">
              {m.reaction_original_item({}, options)}
            </a>
          ) : null}
          <Button
            className="ui-control-sm"
            type="button"
            variant="outline"
            size="sm"
            disabled={entry.phase === 'pending' || !scope.canRetry(entry.command)}
            onClick={() => {
              if (!scope.canRetry(entry.command)) return;
              void scope.recovery.retry(entry);
            }}
          >
            {m.editorial_retry({}, options)}
          </Button>
          <Button
            className="ui-control-sm"
            type="button"
            variant="ghost"
            size="sm"
            disabled={entry.phase === 'pending'}
            onClick={() => {
              if (entry.phase === 'pending' || !scope.canReview(entry.command)) return;
              scope.recovery.discard(entry.command.key);
              onRefresh?.(entry.occurrence);
            }}
          >
            {m.reaction_discard({}, options)}
          </Button>
        </div>
      ))}
    </section>
  ) : null;
}
