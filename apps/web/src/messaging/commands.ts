import type { MessagingCompositions } from './composition';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CommandResult, MessagingCommand, MessagingPort, PendingMessage, Result } from './model';

export function useMessagingCommands(port: MessagingPort, closed: () => void) {
  const visit = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    visit.current = controller;
    return () => controller.abort();
  }, []);

  const run = useCallback(
    async (command: MessagingCommand): Promise<Result<CommandResult> | undefined> => {
      const controller = visit.current;
      if (!controller || controller.signal.aborted) return;
      const result = await port.command(command, controller.signal).catch(() => ({ kind: 'unavailable' as const }));
      if (controller.signal.aborted) return;
      if (result.kind === 'closed') closed();
      return result;
    },
    [closed, port],
  );

  return { run };
}

/** Bind a retry to the last identical submission within the open form. */
export function useMessagingCreationKey() {
  const attempt = useRef<{ payload: string; id: string }>(null);

  return {
    forPayload(payload: unknown) {
      const serialized = JSON.stringify(payload);
      if (attempt.current?.payload !== serialized) {
        attempt.current = { payload: serialized, id: crypto.randomUUID() };
      }
      return attempt.current.id;
    },
    confirm(id: string) {
      if (attempt.current?.id === id) attempt.current = null;
    },
  };
}

export function useMessagingOutbox(
  port: MessagingPort,
  conversationId: string,
  membershipId: string,
  closed: () => void,
  compositions: MessagingCompositions,
) {
  const saved = compositions.read(conversationId, membershipId);
  const [draft, setDraft] = useState(saved?.draft ?? '');
  // Leaving a reader aborts its commands. Only an explicit retry can resume an uncertain send.
  const [pending, setPending] = useState<PendingMessage[]>(
    () => saved?.pending.map((entry) => ({ ...entry, status: 'failed' })) ?? [],
  );
  const [attempts] = useState(() => new Map(pending.map((entry) => [entry.clientMessageId, entry.body])));
  useLayoutEffect(() => {
    compositions.save(conversationId, membershipId, draft, pending);
  }, [compositions, conversationId, membershipId, draft, pending]);
  const sending = useRef(new Set<string>());
  const { run } = useMessagingCommands(port, closed);

  async function send(clientMessageId: string) {
    const body = attempts.get(clientMessageId);
    if (!body || sending.current.has(clientMessageId)) return;
    sending.current.add(clientMessageId);
    setPending((previous) =>
      previous.map((entry) => (entry.clientMessageId === clientMessageId ? { ...entry, status: 'sending' } : entry)),
    );
    const result = await run({ kind: 'send', conversationId, membershipId, clientMessageId, body });
    sending.current.delete(clientMessageId);
    if (!result || !attempts.has(clientMessageId)) return;
    if (result.kind === 'ready') {
      attempts.delete(clientMessageId);
      setPending((previous) => previous.filter((entry) => entry.clientMessageId !== clientMessageId));
    } else {
      setPending((previous) =>
        previous.map((entry) => (entry.clientMessageId === clientMessageId ? { ...entry, status: 'failed' } : entry)),
      );
    }
    return result;
  }

  const retire = useCallback(() => {
    attempts.clear();
    sending.current.clear();
    setDraft('');
    setPending([]);
  }, [attempts]);

  return {
    draft,
    setDraft,
    pending,
    retire,
    retry: send,
    send(body: string, preserveDraft = false) {
      const clientMessageId = crypto.randomUUID();
      attempts.set(clientMessageId, body);
      if (!preserveDraft) setDraft('');
      setPending((previous) => [...previous, { clientMessageId, body, status: 'sending' }]);
      return send(clientMessageId);
    },
  };
}
