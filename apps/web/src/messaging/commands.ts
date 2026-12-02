import { useCallback, useEffect, useRef, useState } from 'react';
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
) {
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const attempts = useRef(new Map<string, string>());
  const sending = useRef(new Set<string>());
  const { run } = useMessagingCommands(port, closed);

  async function send(clientMessageId: string) {
    const body = attempts.current.get(clientMessageId);
    if (!body || sending.current.has(clientMessageId)) return;
    sending.current.add(clientMessageId);
    setPending((previous) =>
      previous.map((entry) => (entry.clientMessageId === clientMessageId ? { ...entry, status: 'sending' } : entry)),
    );
    const result = await run({ kind: 'send', conversationId, membershipId, clientMessageId, body });
    sending.current.delete(clientMessageId);
    if (!result || !attempts.current.has(clientMessageId)) return;
    if (result.kind === 'ready') {
      attempts.current.delete(clientMessageId);
      setPending((previous) => previous.filter((entry) => entry.clientMessageId !== clientMessageId));
    } else {
      setPending((previous) =>
        previous.map((entry) => (entry.clientMessageId === clientMessageId ? { ...entry, status: 'failed' } : entry)),
      );
    }
    return result;
  }

  const retire = useCallback(() => {
    attempts.current.clear();
    sending.current.clear();
    setDraft('');
    setPending([]);
  }, []);

  return {
    draft,
    setDraft,
    pending,
    retire,
    retry: send,
    send(body: string) {
      const clientMessageId = crypto.randomUUID();
      attempts.current.set(clientMessageId, body);
      setDraft('');
      setPending((previous) => [...previous, { clientMessageId, body, status: 'sending' }]);
      return send(clientMessageId);
    },
  };
}
