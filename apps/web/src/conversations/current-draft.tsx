import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { ConversationDraft } from '@rezics/document/conversation';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { browserSessionOwner } from '../session/browser-state';
import { readDraft, type Failure, type Outcome } from './actions';
import { failure, help } from './common';

// An observation can update a clean editor after a conflict. It never settles
// the original command or supplies authority to resubmit it.
export function CurrentDraft({
  accountId,
  id,
  replace,
  retire,
}: {
  accountId: string;
  id: string;
  replace: ((draft: ConversationDraft) => void) | undefined;
  retire: (reason: Failure) => void;
}) {
  const [result, receive] = useState<Outcome<ConversationDraft>>();
  const [clean] = useState(!!replace);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  useVisibleRead(id, result ? null : 0, () => {
    const owner = browserSessionOwner.getSnapshot();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    void readDraft({ data: { accountId, id }, signal })
      .catch(() => ({ ok: false, reason: 'unavailable' }) as const)
      .then((answer) => {
        if (!signal.aborted && owner === browserSessionOwner.getSnapshot()) receive(answer);
      });
  });
  useLayoutEffect(() => {
    if (result?.ok && clean && replace) replace(result.value);
    if (result && !result.ok && (result.reason === 'missing' || result.reason === 'denied')) retire(result.reason);
  }, [result, clean, replace, retire]);
  if (!result)
    return (
      <p className={help} role="status">
        {m.studio_workspace_opening()}
      </p>
    );
  return (
    <p className={help + ' basis-full'} role="status">
      {m.knowledge_private_current_head()} ·{' '}
      {result.ok ? (
        <>
          <bdi>{result.value.conversation.title}</bdi> <ResourceIdentifier value={result.value.revisionId} />
        </>
      ) : (
        failure(result.reason)
      )}
    </p>
  );
}
