import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  changedClient,
  developerRequest,
  type Change,
  type Client,
  type Command,
  type Inventory,
  type Result,
} from './developer-apps';

export type Editor =
  | { action: 'create'; app?: Client }
  | { action: 'submit'; client_id: string }
  | { action: 'unlist' | 'retire'; client_id: string };

type Ready = {
  kind: 'ready';
  inventory: Inventory;
  editor?: Editor;
  busy?: boolean;
  invalid?: boolean;
  changed?: Client;
};
type Page = Ready | Exclude<Result, { kind: 'ready' }> | { kind: 'loading' | 'review' };
const loading: Page = { kind: 'loading' };

// Only identifiers from the reviewed list survive an interrupted write. Never retain the form or command.
type Review = {
  accountId: string;
  organizationId: string | undefined;
  action: Change['action'] | 'register';
  appId?: string;
  clientId?: string;
};
type Uncertainty = 'none' | 'shown' | 'dismissed' | Review;

function reviewFor({ inventory, editor }: Ready): Uncertainty {
  if (!editor) return 'shown';
  const owner = { accountId: inventory.account_id, organizationId: inventory.organization?.organization_id };
  if (editor.action === 'create')
    return editor.app ? { ...owner, action: 'register', appId: editor.app.app_id } : { ...owner, action: 'create' };
  const client = inventory.apps.find((row) => row.client_id === editor.client_id);
  if (!client) return 'shown';
  return { ...owner, action: editor.action, appId: client.app_id, clientId: client.client_id };
}

function samePublisher(review: Review, inventory: Inventory) {
  return review.accountId === inventory.account_id && review.organizationId === inventory.organization?.organization_id;
}

function afterReply(previous: Uncertainty, result: Result): Uncertainty {
  if (typeof previous !== 'object') return previous;
  if (result.kind === 'denied' || result.kind === 'signedOut') return 'shown';
  if (result.kind === 'ready' && !samePublisher(previous, result.inventory)) return 'shown';
  return previous;
}

function commandFor(change: Change, inventory: Inventory): Command {
  const command = { ...change, account_id: inventory.account_id };
  return inventory.organization
    ? { ...command, organization_id: inventory.organization.organization_id, revision: inventory.revision }
    : command;
}

export function useDeveloperSession(request: typeof developerRequest, organizationId?: string) {
  const [page, setPage] = useState<Page>(loading);
  const [uncertainty, setUncertainty] = useState<Uncertainty>('none');
  const current = useRef<Page>(loading);
  const active = useRef<AbortController | null>(null);
  const hidden = useRef(false);
  const opener = useRef<HTMLButtonElement | null>(null);

  const show = useCallback((next: Page) => {
    current.current = next;
    setPage(next);
  }, []);

  const run = useCallback(
    async (change?: Change) => {
      const before = current.current;
      if (hidden.current || active.current) return;
      if (change && (before.kind !== 'ready' || !before.editor)) return;
      const controller = new AbortController();
      active.current = controller;
      show(before.kind === 'ready' ? { ...before, busy: true, invalid: false } : loading);

      const command: Command =
        change && before.kind === 'ready'
          ? commandFor(change, before.inventory)
          : organizationId === undefined
            ? { action: 'list' }
            : { action: 'list', organization_id: organizationId };
      const result = await request(command, controller.signal).catch((): Result => ({ kind: 'unavailable' }));
      if (active.current !== controller) return;
      active.current = null;

      if (change && before.kind === 'ready') {
        if ((change.action === 'create' || change.action === 'submit') && result.kind === 'invalid') {
          show({ ...before, invalid: true });
          return;
        }
        opener.current = null;
        if (result.kind === 'ready') {
          const changed = changedClient(before.inventory, result.inventory, change);
          if (changed) {
            show({ ...result, changed });
            return;
          }
        }
        // The issuer can lose the session during its final check after a change has committed.
        if (result.kind !== 'invalid' && result.kind !== 'limited')
          setUncertainty(afterReply(reviewFor(before), result));
        if (result.kind === 'ready' || result.kind === 'unavailable') {
          show({ kind: 'review' });
          return;
        }
      } else setUncertainty((previous) => afterReply(previous, result));
      if (result.kind === 'ready' && result.inventory.organization?.organization_id !== organizationId) {
        show({ kind: 'unavailable' });
        return;
      }
      show(result);
    },
    [request, show, organizationId],
  );

  useLayoutEffect(() => {
    function clear() {
      const before = current.current;
      if (before.kind === 'ready' && before.busy && before.editor) setUncertainty(reviewFor(before));
      active.current?.abort();
      active.current = null;
      opener.current = null;
      show(loading);
    }
    function hide() {
      hidden.current = true;
      flushSync(clear);
    }
    function restore(event: PageTransitionEvent) {
      if (!event.persisted) return;
      hidden.current = false;
      void run();
    }
    hidden.current = false;
    void run();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      hidden.current = true;
      clear();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [run, show]);

  const guard =
    uncertainty !== 'none' ||
    (page.kind === 'ready' &&
      !!page.editor &&
      (page.editor.action === 'create' || page.editor.action === 'submit' || page.busy));
  useLayoutEffect(() => {
    if (!guard) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [guard]);

  function edit(editor: Editor, button: HTMLButtonElement) {
    if (page !== current.current || page.kind !== 'ready' || page.busy || page.editor) return;
    opener.current = button;
    show({ kind: 'ready', inventory: page.inventory, editor });
  }

  function cancel() {
    if (page !== current.current || page.kind !== 'ready' || page.busy) return;
    flushSync(() => show({ kind: 'ready', inventory: page.inventory }));
    opener.current?.focus();
    opener.current = null;
  }

  const review =
    page.kind === 'ready' && typeof uncertainty === 'object' && samePublisher(uncertainty, page.inventory)
      ? uncertainty
      : undefined;
  const target =
    page.kind === 'ready' && review?.appId
      ? page.inventory.apps.find(
          (row) => row.app_id === review.appId && (!review.clientId || row.client_id === review.clientId),
        )
      : undefined;

  return {
    page,
    edit,
    cancel,
    submit(change: Change) {
      if (page === current.current) void run(change);
    },
    reload() {
      if (page === current.current && !(page.kind === 'ready' && page.editor)) void run();
    },
    uncertain: uncertainty === 'shown' || typeof uncertainty === 'object',
    review: review && { action: review.action, target },
    dismiss: () => setUncertainty('dismissed'),
  };
}
