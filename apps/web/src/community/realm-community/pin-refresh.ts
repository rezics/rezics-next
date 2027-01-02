import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { useLayoutEffect, useRef } from 'react';
import type { RealmPageAdmission } from '../realm-page-lifetime';

type PinReturn = {
  readId: string;
  scope: string;
  thread: string;
  top: number;
  menu: boolean;
  release: () => void;
};

// A Realm read can replace the entire discussion list and its row controls.
// Remember only the keyboard destination in this visit, never pin authority.
export function usePinRefresh(admission: RealmPageAdmission, read: () => Promise<unknown>) {
  const scope = JSON.stringify([
    admission.sessionRevision,
    admission.sessionSubject,
    admission.sessionCredentialFingerprint,
    admission.expectedReader,
    admission.credentialMode,
    admission.target,
    admission.realmId,
    admission.locale,
  ]);
  const focus = usePageResultFocus(scope);
  const pending = useRef<PinReturn | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current?.release();
      pending.current = null;
    },
    [scope],
  );
  function arrive(root: HTMLElement) {
    const intent = pending.current;
    if (!intent || admission.readId === intent.readId || scope !== intent.scope) return;
    pending.current = null;
    intent.release();
    const row = Array.from(root.querySelectorAll<HTMLElement>('[data-thread-id]')).find(
      (item) => item.dataset.threadId === intent.thread,
    );
    const target =
      (intent.menu && row?.querySelector<HTMLElement>('[data-slot="content-action-trigger"]')) ||
      row?.querySelector<HTMLElement>('a[href]') ||
      null;
    focus.settle(target);
    // The router resets its document scroll as the new route finishes rendering.
    if (row && target && target.ownerDocument.activeElement === target) {
      requestAnimationFrame(() => {
        if (!target.isConnected || target.ownerDocument.activeElement !== target) return;
        window.scrollBy({ top: row.getBoundingClientRect().top - intent.top, behavior: 'instant' });
      });
    }
  }

  async function refresh(root: HTMLElement | null) {
    const control = root?.ownerDocument.activeElement;
    const row = control?.closest<HTMLElement>('[data-thread-id]');
    const thread = row?.dataset.threadId;
    if (!root || !row || !thread || !(control instanceof HTMLElement) || !root.contains(row)) return read();
    pending.current?.release();
    const track = () => {
      const active = row.ownerDocument.activeElement;
      if (!(active instanceof HTMLElement) || !row.contains(active)) return;
      intent.menu = active.dataset.slot === 'content-action-trigger';
      focus.capture(active);
    };
    const intent: PinReturn = {
      readId: admission.readId,
      scope,
      thread,
      top: row.getBoundingClientRect().top,
      menu: false,
      release: () => row.removeEventListener('focusin', track),
    };
    pending.current = intent;
    track();
    row.addEventListener('focusin', track);
    try {
      return await read();
    } catch (error) {
      if (pending.current === intent) {
        intent.release();
        pending.current = null;
        focus.settle(null);
      }
      throw error;
    }
  }
  return { refresh, arrive };
}
