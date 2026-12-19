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

function commandFor(change: Change, inventory: Inventory): Command {
  const command = { ...change, account_id: inventory.account_id };
  return inventory.organization
    ? { ...command, organization_id: inventory.organization.organization_id, revision: inventory.revision }
    : command;
}

export function useDeveloperSession(request: typeof developerRequest, organizationId?: string) {
  const [page, setPage] = useState<Page>(loading);
  const [uncertainty, setUncertainty] = useState<'none' | 'shown' | 'dismissed'>('none');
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
        if (result.kind !== 'invalid' && result.kind !== 'limited') setUncertainty('shown');
        if (result.kind === 'ready' || result.kind === 'unavailable') {
          show({ kind: 'review' });
          return;
        }
      }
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
      if (before.kind === 'ready' && before.busy && before.editor) setUncertainty('shown');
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
    uncertain: uncertainty === 'shown',
    dismiss: () => setUncertainty('dismissed'),
  };
}
