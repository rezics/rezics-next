import type { QueryClient } from '@tanstack/react-query';
import type { ConversationDraft } from '@rezics/document/conversation';
import type { MemoReceipt } from '../knowledge/memo';
import { browserObservation } from '../reader/lifetime';
import { readDraft, type Outcome } from './actions';

export type SavedSource = Pick<ConversationDraft, 'id' | 'revisionId'>;
export type Answer = SavedSource & { turn: number; messageId: string; parentId: string | undefined };

export async function checkedAnswer(
  accountId: string,
  answer: Answer,
  signal?: AbortSignal,
): Promise<Outcome<ConversationDraft>> {
  try {
    const result = await readDraft({ data: { accountId, id: answer.id }, ...(signal && { signal }) });
    if (!result.ok) return result;
    const draft = result.value;
    const message = draft.conversation.messages[answer.turn - 1];
    return draft.id === answer.id &&
      draft.revisionId === answer.revisionId &&
      message?.id === answer.messageId &&
      message.parentId === answer.parentId
      ? result
      : { ok: false, reason: 'stale' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export function sameMemo(a: MemoReceipt, b: MemoReceipt) {
  return a.memoId === b.memoId && a.versionId === b.versionId && a.revisionId === b.revisionId;
}

type Shortcut = {
  answer: Answer;
  receipt: MemoReceipt;
  current: () => boolean;
  clear: () => void;
  subscribe: (notify: () => void) => () => void;
};
const shortcuts = new WeakMap<QueryClient, Shortcut>();

// Keep one position outside both documents, route history and query data.
export function keepAnswer(client: QueryClient, admitted: () => boolean, receipt: MemoReceipt, answer: Answer) {
  if (!admitted()) return;
  shortcuts.get(client)?.clear();
  const lifetime = browserObservation(client);
  const listeners = new Set<() => void>();
  const expires = Date.now() + 15 * 60_000;
  const shortcut: Shortcut = {
    receipt,
    answer,
    current: () => shortcuts.get(client) === shortcut && Date.now() < expires && admitted(),
    clear,
    subscribe(notify) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
  };
  function clear() {
    if (shortcuts.get(client) !== shortcut) return;
    shortcuts.delete(client);
    stop();
    stopExposure();
    window.removeEventListener('pagehide', clear);
    clearTimeout(timer);
    for (const listener of listeners) lifetime.publish(listener);
    listeners.clear();
  }
  const stop = lifetime.subscribeRetirement(clear);
  const stopExposure = lifetime.subscribeCache(({ query }) => {
    if (query.queryKey[0] === 'exposure' && !admitted()) clear();
  });
  window.addEventListener('pagehide', clear);
  const timer = setTimeout(clear, expires - Date.now());
  shortcuts.set(client, shortcut);
}

export function savedAnswer(client: QueryClient, memo: MemoReceipt) {
  const shortcut = shortcuts.get(client);
  return shortcut && sameMemo(shortcut.receipt, memo) && shortcut.current() ? shortcut : undefined;
}
