import { openResourceDetails, closeResourceDetails } from './support/resource-details';
import { installReactGlobals } from './support/dom-globals.ts';
import { expect, test } from 'bun:test';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { act, type ComponentProps } from 'react';
import { RealmClaimStatusView } from '../src/community/realm-claim-status-page';
import { createRealmClaimCallerLifetime } from '../src/community/realm-claim-caller-lifetime';
import type {
  RealmClaimStatus,
  RealmClaimStatusAdapter,
  RealmClaimStatusRead,
} from '../src/community/realm-claim-status';
import { orphan, receipt } from '../src/stories/realms/claims/claim-workflow/example';
import { m } from '../src/paraglide/messages.js';
import { getLocale, localizeHref, setLocale } from '../src/paraglide/runtime.js';

// Reuse the claim controller's declared examples. These are not native recordings or authority proof.
const pending: RealmClaimStatus = {
  realmId: receipt.realmId,
  requestId: receipt.requestId,
  orphanedAt: receipt.orphanedAt,
  requestedAt: receipt.requestedAt,
  approvedAt: null,
  currentEpisode: true,
  state: 'pending',
};
const approved: RealmClaimStatus = {
  ...pending,
  state: 'approved',
  approvedAt: '2026-10-31T12:34:56.123456Z',
};
function own(claimRequest: RealmClaimStatus = pending): RealmClaimStatusRead {
  return {
    kind: 'ready',
    claimRequest,
    source: !claimRequest.currentEpisode
      ? { ...orphan, orphanedAt: '2026-11-01T00:00:00.000Z', claimEligibleAt: '2026-12-01T00:00:00.000Z' }
      : claimRequest.state === 'approved'
        ? { ...orphan, ownershipState: 'owned', governanceReadOnly: false, orphanedAt: null, claimEligibleAt: null }
        : orphan,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

type ViewProps = ComponentProps<typeof RealmClaimStatusView>;
async function mounted(
  run: (view: {
    host: HTMLElement;
    render: (initial: RealmClaimStatusRead, props?: Partial<ViewProps>) => Promise<void>;
    tab: () => Promise<void>;
    click: (element: HTMLElement) => Promise<void>;
  }) => Promise<void>,
) {
  const previousLocale = getLocale();
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/realms/example' });
  const restoreDomGlobals = installReactGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    MutationObserver: window.MutationObserver,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: window.document });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const adapter: RealmClaimStatusAdapter = { read: async () => own() };
  try {
    setLocale('en', { reload: false });
    await run({
      host,
      render: async (initial, props = {}) => {
        await act(async () =>
          root.render(
            <LoadingFeedbackProvider label={m.route_loading_page()}>
              <RealmClaimStatusView
                realmId={orphan.realmId}
                requestId={receipt.requestId}
                initial={initial}
                adapter={adapter}
                {...props}
              />
            </LoadingFeedbackProvider>,
          ),
        );
      },
      tab: async () => {
        await act(async () => user.tab());
      },
      click: async (element) => {
        await act(async () => user.click(element));
      },
    });
  } finally {
    await act(async () => root.unmount());
    host.remove();
    setLocale(previousLocale, { reload: false });
    await window.happyDOM.close();
    restoreDomGlobals();
  }
}

function noReceipt(host: HTMLElement) {
  expect(host.innerHTML).not.toContain(receipt.requestId);
  for (const value of [pending.orphanedAt, orphan.claimEligibleAt!, pending.requestedAt, approved.approvedAt!])
    expect(host.innerHTML).not.toContain(value);
  expect(host.querySelectorAll('time, details')).toHaveLength(0);
  expect(host.querySelectorAll('h2')).toHaveLength(0);
}
function refresh(host: HTMLElement) {
  const button = host.querySelector<HTMLButtonElement>('section button');
  expect(button).not.toBeNull();
  return button!;
}

test('Own Realm claim status keeps human outcome and episode dates primary with reachable exact request reference and unchanged native retirement and refresh', async () => {
  await mounted(async ({ host, render, tab, click }) => {
    const reads: unknown[] = [];
    const adapter: RealmClaimStatusAdapter = {
      read: async (input) => {
        reads.push(input);
        return own();
      },
    };
    await render(own(), { adapter });
    expect(host.querySelectorAll('h1')).toHaveLength(1);
    expect(host.querySelector('h1')?.textContent).toBe(m.realm_claim_status_heading());
    expect(host.querySelectorAll('h2')).toHaveLength(1);
    const heading = host.querySelector('h2')!;
    expect(heading.textContent).toBe(m.realm_claim_pending());
    expect(heading.closest('article')?.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(host.textContent).toContain(m.realm_claim_review_help());
    expect(host.textContent).not.toContain(m.realm_claim_status_old_episode());

    const summary = host.querySelector<HTMLButtonElement>('[data-slot="resource-details"] button')!;
    expect(host.textContent).not.toContain(receipt.requestId);

    for (const [label, value] of [
      [m.realm_claim_orphaned_at(), pending.orphanedAt],
      [m.realm_claim_eligible_at(), orphan.claimEligibleAt!],
      [m.realm_claim_requested_at(), pending.requestedAt],
    ] as const) {
      const time = host.querySelector(`time[datetime="${value}"]`)!;
      expect(time).not.toBeNull();
      expect(time.closest('details')).toBeNull();
      expect(time.textContent).toContain('UTC');
      expect(time.title).toBe(value);
      expect(time.parentElement?.previousElementSibling?.textContent).toBe(label);
    }

    const back = host.querySelector<HTMLAnchorElement>('a')!;
    const check = refresh(host);
    expect(host.querySelectorAll('a')).toHaveLength(1);
    expect(back.textContent).toBe(m.realm_claim_status_back());
    expect(back.getAttribute('href')).toBe(localizeHref(`/realms/${orphan.realmId}`));
    expect(check.textContent).toBe(m.realm_claim_status_check_again());
    expect(host.querySelectorAll('section button:not([data-slot="content-action-trigger"])')).toHaveLength(1);
    expect(back.contains(check)).toBe(false);
    await tab();
    expect(document.activeElement).toBe(back);
    for (const control of host.querySelectorAll('header button')) {
      await tab();
      expect(document.activeElement).toBe(control);
    }
    await tab();
    expect(document.activeElement).toBe(check);
    await tab();
    expect(document.activeElement).toBe(summary);
    const details = await openResourceDetails(host, m.community_management_details_claim_summary());
    const reference = details.querySelector('dd button code')!;
    expect(reference.textContent).toBe(receipt.requestId);
    expect(reference.getAttribute('dir')).toBe('ltr');
    expect(details.textContent).toContain(orphan.realmId);
    expect(reads).toEqual([]);
    expect(host.textContent).not.toContain(m.realm_claim_request());
  });
});

test('current and earlier pending/approved episodes retain visible outcomes, warnings and full UTC precision in both text directions', async () => {
  await mounted(async ({ host, render }) => {
    for (const direction of ['ltr', 'rtl']) {
      host.dir = direction;
      for (const state of [pending, approved]) {
        for (const currentEpisode of [true, false]) {
          const row = { ...state, currentEpisode, requestedAt: '2026-10-31T10:00:00.654321Z' };
          await render(own(row));
          expect(host.querySelector('h2')?.textContent).toBe(
            row.state === 'approved'
              ? m.realm_claim_status_approved()
              : currentEpisode
                ? m.realm_claim_pending()
                : m.realm_claim_status_previous(),
          );
          expect(host.textContent).toContain(
            currentEpisode
              ? row.state === 'approved'
                ? m.realm_claim_status_approved_help()
                : m.realm_claim_review_help()
              : row.state === 'approved'
                ? m.realm_claim_status_old_episode()
                : m.realm_claim_status_old_pending(),
          );
          expect(Array.from(host.querySelectorAll('time'), (time) => time.dateTime)).toEqual([
            row.orphanedAt,
            ...(currentEpisode && row.state === 'pending' ? [orphan.claimEligibleAt!] : []),
            row.requestedAt,
            ...(row.approvedAt ? [row.approvedAt] : []),
          ]);
          for (const time of host.querySelectorAll('time')) {
            expect(time.title).toBe(time.dateTime);
            expect(time.textContent).toContain('UTC');
            expect(time.closest('details, [hidden]')).toBeNull();
          }
          const details = await openResourceDetails(host, m.community_management_details_claim_summary());
          expect(details.querySelector('dd')?.textContent).toBe(receipt.requestId);
          await closeResourceDetails(details);
          expect(host.querySelectorAll('a')).toHaveLength(1);
          expect(host.querySelectorAll('section button:not([data-slot="content-action-trigger"])')).toHaveLength(1);
        }
      }
    }
  });
});

test('manual checks use the original exact input once, keep the receipt while busy, and recover without a new claim or automatic retry', async () => {
  await mounted(async ({ host, render, click }) => {
    const reads: Parameters<RealmClaimStatusAdapter['read']>[0][] = [];
    let reply = deferred<RealmClaimStatusRead>();
    const adapter: RealmClaimStatusAdapter = {
      read: (input) => {
        reads.push(input);
        return reply.promise;
      },
    };
    await render(own(), { adapter });
    expect(reads).toHaveLength(0);
    await click(refresh(host));
    expect(reads).toEqual([{ realmId: orphan.realmId, requestId: receipt.requestId }]);
    expect(host.querySelector('h2')?.textContent).toBe(m.realm_claim_pending());
    expect(host.querySelector('section')?.getAttribute('aria-busy')).toBe('true');
    expect(refresh(host).getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(refresh(host));
    expect(host.querySelectorAll('[role="progressbar"]')).toHaveLength(1);
    expect(refresh(host).textContent).toBe(m.realm_claim_status_checking());
    expect(host.querySelector('a')?.textContent).toBe(m.realm_claim_status_back());
    await click(refresh(host));
    expect(reads).toHaveLength(1);
    await act(async () => reply.reject(new Error('Illustrative foreground read failure')));
    expect(host.querySelector('[role="progressbar"]')).toBeNull();
    noReceipt(host);
    expect(host.textContent).toContain(m.realm_claim_status_unavailable());
    expect(refresh(host).disabled).toBe(false);
    expect(reads).toHaveLength(1);
    reply = deferred<RealmClaimStatusRead>();
    await click(refresh(host));
    expect(reads).toHaveLength(2);
    expect(reads[1]).toEqual(reads[0]);
    await act(async () => reply.resolve(own(approved)));
    expect(host.querySelector('section')?.getAttribute('aria-busy')).toBe('false');
    expect(host.querySelector('h2')?.textContent).toBe(m.realm_claim_status_approved());
    expect(host.textContent).toContain(m.realm_claim_status_approved_help());
    expect(refresh(host).disabled).toBe(false);
    expect(host.querySelectorAll('section button:not([data-slot="content-action-trigger"])')).toHaveLength(1);
    expect(reads).toHaveLength(2);
  });
});

test('withheld projections remove all receipt material from the DOM, including an opened reference disclosure', async () => {
  await mounted(async ({ host, render, click }) => {
    for (const kind of ['signed-out', 'denied', 'closed', 'unavailable'] as const) {
      await render(own(approved));
      await openResourceDetails(host, m.community_management_details_claim_summary());
      await render({ kind });
      noReceipt(host);
      if (kind !== 'unavailable') expect(host.querySelector('a')?.getAttribute('href')).toBe(localizeHref('/realms'));
      expect(host.querySelector('[role="status"]')?.textContent).toBe(
        kind === 'signed-out'
          ? m.realm_claim_status_signed_out()
          : kind === 'denied'
            ? m.realm_claim_status_denied()
            : kind === 'closed'
              ? m.realm_claim_status_closed()
              : m.realm_claim_status_unavailable(),
      );
    }
    await render(own(approved), { ready: false });
    noReceipt(host);
    expect(refresh(host).disabled).toBe(true);
    await render({ kind: 'signed-out' }, { ready: false });
    noReceipt(host);
    expect(host.textContent).toContain(m.realm_claim_status_signed_out());
  });
});

test('actual caller lifetime retirement withholds an admitted receipt and suppresses its late foreground result', async () => {
  await mounted(async ({ host, render, click }) => {
    const lifetime = createRealmClaimCallerLifetime(() => true);
    const reply = deferred<RealmClaimStatusRead>();
    const reads: unknown[] = [];
    const adapter: RealmClaimStatusAdapter = {
      read: (input) => {
        reads.push(input);
        return reply.promise;
      },
    };
    await render(own(approved), { lifetime, adapter });
    await openResourceDetails(host, m.community_management_details_claim_summary());
    await act(async () => lifetime.retire());
    await render(own(approved), { lifetime, adapter, connectionRevision: lifetime.snapshot() });
    noReceipt(host);
    expect(refresh(host).disabled).toBe(true);
    expect(reads).toHaveLength(0);

    const currentLifetime = createRealmClaimCallerLifetime(() => true);
    await render(own(), { lifetime: currentLifetime, adapter });
    await click(refresh(host));
    expect(reads).toHaveLength(1);
    await act(async () => currentLifetime.retire());
    await render(own(), { lifetime: currentLifetime, adapter, connectionRevision: currentLifetime.snapshot() });
    await act(async () => reply.resolve(own(approved)));
    noReceipt(host);
    expect(refresh(host).disabled).toBe(true);
    expect(reads).toHaveLength(1);
  });
});

test('only a current pending claimant can confirm withdrawal from the exact status page', async () => {
  await mounted(async ({ host, render, click }) => {
    const withdrawals: unknown[] = [];
    const readback: unknown[] = [];
    const withdrawnAt = '2026-10-31T13:00:00.000Z';
    const adapter: RealmClaimStatusAdapter = {
      async withdraw(input) {
        withdrawals.push(input);
        const { currentEpisode: _episode, approvedAt: _approval, ...identity } = pending;
        return { kind: 'withdrawn', receipt: { ...identity, state: 'withdrawn', withdrawnAt } };
      },
      async read(input) {
        readback.push(input);
        return own({ ...pending, state: 'withdrawn', withdrawnAt });
      },
    };
    const button = (title: string) => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === title);
    await render(own({ ...pending, currentEpisode: false }), { adapter });
    expect(button(m.realm_claim_withdraw())).toBeUndefined();
    await render(own(), { adapter });
    await click(button(m.realm_claim_withdraw())!);
    expect(host.textContent).toContain(m.realm_claim_withdraw_confirmation());
    expect(document.activeElement).toBe(button(m.realm_claim_withdraw_cancel()));
    expect(withdrawals).toEqual([]);
    await click(button(m.realm_claim_withdraw_cancel())!);
    expect(document.activeElement).toBe(button(m.realm_claim_withdraw()));
    await click(button(m.realm_claim_withdraw())!);
    await click(button(m.realm_claim_withdraw_confirm())!);
    const exact = { realmId: pending.realmId, requestId: pending.requestId };
    expect(withdrawals).toEqual([{ ...exact, idempotencyKey: expect.any(String) }]);
    expect(readback).toEqual([exact]);
    expect(host.querySelector('h2')?.textContent).toBe(m.realm_claim_status_withdrawn());
    expect(host.querySelector(`time[datetime="${withdrawnAt}"]`)).not.toBeNull();
    const panel = await openResourceDetails(host, m.community_management_details_claim_summary());
    expect(panel.querySelector('dd')?.textContent).toBe(pending.requestId);
    expect(button(m.realm_claim_withdraw())).toBeUndefined();
  });
});
