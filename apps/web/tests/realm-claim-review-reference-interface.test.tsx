import { pageButton } from './support/visited-page';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { openResourceDetails, closeResourceDetails } from './support/resource-details';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, spyOn, test } from 'bun:test';
import { act } from 'react';
import { RealmClaimReviewView } from '../src/community/realm-claim-review-page';
import type {
  RealmClaimApprovalInput,
  RealmClaimApprovalResult,
  RealmClaimReviewAdapter,
  RealmClaimReviewRead,
} from '../src/community/realm-claim-review';
import { createRealmClaimCallerLifetime } from '../src/community/realm-claim-caller-lifetime';
import { pendingReview, reviewExample, reviewRequest } from '../src/stories/staff/communities/review-workflow/example';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';

const { Window } = await import('happy-dom');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('Realm claim review prioritizes the human request and preserves visible approval identity dates outcomes and reachable exact references', async () => {
  const previousLocale = getLocale();
  const window = new Window({ url: 'https://site.test/en/realms/example/claims' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    location: window.location,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLFormElement: window.HTMLFormElement,
    matchMedia: window.matchMedia.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  let root: ReturnType<typeof createRoot> | undefined;
  const fetches = spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw new Error('The review presentation must not add network work');
  });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const empty: RealmClaimReviewRead = { kind: 'ready', page: { claimRequests: [], next: null } };
  type Props = Parameters<typeof RealmClaimReviewView>[0];
  async function mount(props: Omit<Props, 'realmId'>, direction = 'ltr') {
    if (root) await act(async () => root!.unmount());
    host.dir = direction;
    root = createRoot(host);
    await act(async () => {
      root!.render(<RealmClaimReviewView realmId={reviewRequest.realmId} {...props} />);
      await tick();
    });
  }
  function button(label: string, region: ParentNode = host) {
    const found = [...region.querySelectorAll<HTMLButtonElement>('button')].filter(
      (node) => node.textContent?.trim() === label,
    );
    expect(found).toHaveLength(1);
    return found[0]!;
  }
  async function click(label: string, region: ParentNode = host) {
    await act(async () => {
      const target = button(label, region);
      target.focus();
      target.click();
      await tick();
    });
  }
  function identity(region: ParentNode) {
    expect((region as Element).textContent).toContain(reviewRequest.claimant!.label);
    expect((region as Element).textContent).toContain('@river');
    expect((region as Element).textContent).not.toContain(reviewRequest.claimantAccountId);
  }
  async function references(region: ParentNode, requestId = reviewRequest.requestId) {
    const details = await openResourceDetails(region as Element, m.community_management_details_claim_summary());
    for (const [label, value] of [
      [m.realm_review_realm(), reviewRequest.realmId],
      [m.realm_claim_reference(), requestId],
    ]) {
      const field = [...details!.querySelectorAll('dt')].find((node) => node.textContent === label);
      expect(field?.nextElementSibling?.querySelector('[dir="ltr"]')?.textContent).toBe(value);
    }
    expect(details.textContent).toContain(reviewRequest.claimantAccountId);
    const content = details.cloneNode(true) as HTMLElement;
    await closeResourceDetails(details);
    return content;
  }
  function confirmationRegion() {
    return [...host.querySelectorAll('section[aria-labelledby]')].find(
      (region) =>
        host.ownerDocument.getElementById(region.getAttribute('aria-labelledby')!)?.textContent ===
        m.realm_review_confirm_heading(),
    );
  }
  function noIdentity() {
    for (const value of [reviewRequest.realmId, reviewRequest.requestId, reviewRequest.claimantAccountId])
      expect(host.textContent).not.toContain(value);
    expect(host.querySelector('details')).toBeNull();
    expect(host.querySelector('li')).toBeNull();
    expect(host.textContent).not.toContain(m.realm_review_empty());
    expect(host.textContent).not.toContain(m.realm_review_success());
  }
  function observed(scenario: Parameters<typeof reviewExample>[0]) {
    const example = reviewExample(scenario);
    const reads: { realmId: string; cursor?: string }[] = [];
    const approvals: RealmClaimApprovalInput[] = [];
    const adapter: RealmClaimReviewAdapter = {
      read: async (input) => {
        reads.push(input);
        return example.adapter.read(input);
      },
      approve: async (input) => {
        approvals.push(input);
        return example.adapter.approve(input);
      },
    };
    return { initial: example.initial, adapter, reads, approvals };
  }
  try {
    // Exact full UUIDs are the longest references admitted by the native projection. Longer IDs would
    // be rejected, so the fixtures do not manufacture a long identifier or a claimant display name.
    for (const direction of ['ltr', 'rtl']) {
      for (const locale of ['en', 'de', 'fr', 'es', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] as const) {
        setLocale(locale, { reload: false });
        const example = observed('pending');
        await mount(example, direction);
        expect(host.querySelectorAll('h1')).toHaveLength(1);
        expect(host.querySelector('h1')?.textContent).toBe(m.realm_review_heading());
        expect(host.querySelector('article')?.getAttribute('aria-labelledby')).toBe(host.querySelector('h1')?.id);
        const queue = host.querySelector('ul')!;
        const queueHeading = host.querySelector('h2')!;
        expect(queueHeading.textContent).toBe(m.realm_review_queue());
        expect(queueHeading.textContent).not.toContain(reviewRequest.realmId);
        expect(queue.getAttribute('aria-labelledby')).toBe(queueHeading.id);
        expect(queue.querySelectorAll('li')).toHaveLength(1);
        const row = queue.querySelector('li')!;
        expect(row.querySelector('h3 bdi')?.textContent).toBe(reviewRequest.claimant!.label);
        const guidance = [...host.querySelectorAll('summary')]
          .find((node) => node.textContent === m.realm_review_guidance_heading())
          ?.closest('details');
        expect(guidance?.textContent).toContain(m.realm_review_guidance_authority());
        expect(guidance?.textContent).toContain(m.realm_review_guidance_privacy());
        identity(row);
        expect(row.querySelector('a')?.getAttribute('href')).toBe(reviewRequest.claimant!.href);
        expect(row.querySelectorAll('time')).toHaveLength(1);
        const source = await references(row);
        for (const value of [reviewRequest.requestedAt, reviewRequest.orphanedAt, reviewRequest.claimEligibleAt]) {
          const date = (value === reviewRequest.requestedAt ? row : source).querySelector(`time[datetime="${value}"]`)!;
          expect(date.textContent).toContain('UTC');
        }
        expect(example.reads).toHaveLength(0);
        expect(example.approvals).toHaveLength(0);
        expect(host.textContent).not.toContain(m.realm_review_confirm_heading());
        expect(host.querySelector('a a, a button, button summary')).toBeNull();
        const opener = button(m.realm_review_review());
        const description = opener
          .getAttribute('aria-describedby')!
          .split(' ')
          .map((id) => host.ownerDocument.getElementById(id));
        expect(description.every((element) => row.contains(element))).toBe(true);
        expect(description[0]?.textContent).toContain(reviewRequest.claimant!.label);
        expect(description[0]?.textContent).toContain('@river');
        expect(description[1]?.querySelector('time')?.dateTime).toBe(reviewRequest.requestedAt);
        opener.focus();
        expect(window.document.activeElement).toBe(button(m.realm_review_review()));
        await click(m.realm_review_review());
        expect(example.reads).toEqual([{ realmId: reviewRequest.realmId, inspectRequestId: reviewRequest.requestId }]);
        expect(example.approvals).toHaveLength(0);
        const confirmation = confirmationRegion()!;
        expect(window.document.activeElement).toBe(confirmation);
        expect(confirmation.querySelector('h3')?.textContent).toBe(m.realm_review_confirm_heading());
        expect(host.querySelector('ul')).toBeNull();
        expect(host.textContent).not.toContain(m.realm_review_refresh());
        identity(confirmation);
        expect(confirmation.querySelectorAll('time')).toHaveLength(3);
        await references(confirmation);
        await click(m.realm_review_cancel());
        expect(example.approvals).toHaveLength(0);
        expect(host.querySelectorAll('li')).toHaveLength(1);
        expect(window.document.activeElement).toBe(button(m.realm_review_review()));
        expect(example.reads).toHaveLength(1);
      }
    }
    const { approvalAdvice: _advice, claimant: _claimant, ...displayOnly } = reviewRequest;
    const unadvised = observed('pending');
    await mount({ ...unadvised, initial: { kind: 'ready', page: { claimRequests: [displayOnly], next: null } } });
    expect(button(m.realm_review_review()).disabled).toBe(true);
    expect(host.textContent).not.toContain(m.realm_review_confirm_heading());
    expect(unadvised.reads).toHaveLength(0);
    expect(unadvised.approvals).toHaveLength(0);

    const inspection = await reviewExample('pending').adapter.read({
      realmId: reviewRequest.realmId,
      inspectRequestId: reviewRequest.requestId,
    });
    const delayedReview = deferred<RealmClaimReviewRead>();
    await mount({
      initial: pendingReview,
      adapter: { read: () => delayedReview.promise, approve: reviewExample('success').adapter.approve },
    });
    await click(m.realm_review_review());
    identity(host.querySelector('li')!);
    const movedFocus = host.querySelector('h2')!;
    movedFocus.focus();
    await act(async () => {
      delayedReview.resolve(inspection);
      await tick();
    });
    expect(confirmationRegion()).toBeDefined();
    expect(window.document.activeElement).toBe(movedFocus);

    await mount(observed('pending'));
    const pointerFocus = host.querySelector('h2')!;
    pointerFocus.focus();
    await act(async () => {
      button(m.realm_review_review()).dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
      await tick();
    });
    expect(confirmationRegion()).toBeDefined();
    expect(window.document.activeElement).toBe(pointerFocus);

    setLocale('en', { reload: false });
    const second = {
      ...reviewRequest,
      requestId: '01a1a000-0000-7000-8000-000000000098',
      claimantAccountId: '01a1a000-0000-7000-8000-000000000034',
      approvalAdvice: {
        ...reviewRequest.approvalAdvice!,
        destination: `/v1/realms/${reviewRequest.realmId}/claimRequests/01a1a000-0000-7000-8000-000000000098:approve`,
      },
    };
    const cursor = 'opaque.cursor+/keep?signature=%2F&scope=exact';
    const nextReads: unknown[] = [];
    await mount({
      initial: { kind: 'ready', page: { claimRequests: [], next: cursor } },
      adapter: {
        read: async (input) => {
          nextReads.push(input);
          return { kind: 'ready', page: { claimRequests: [second, reviewRequest], next: null } };
        },
        approve: reviewExample('denied').adapter.approve,
      },
    });
    expect(host.textContent).toContain(m.realm_review_sparse());
    expect(host.textContent).not.toContain(m.realm_review_empty());
    expect(nextReads).toHaveLength(0);
    await act(async () => {
      pageButton(host, 'next')!.click();
      await tick();
    });
    expect(nextReads).toEqual([{ realmId: reviewRequest.realmId, cursor }]);
    const rows = [...host.querySelectorAll('li')];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain(shortenIdentifier(second.claimantAccountId));
    expect(rows[1]!.textContent).toContain(shortenIdentifier(reviewRequest.claimantAccountId));
    expect(pageButton(host, 'next')).toBeUndefined();

    for (const kind of ['invalid-cursor', 'stale-cursor'] as const) {
      await mount({ initial: { kind }, adapter: reviewExample('pending').adapter });
      expect(host.textContent).toContain(
        kind === 'invalid-cursor' ? m.rw_claims_invalid_page() : m.rw_claims_stale_page(),
      );
      expect(host.textContent).not.toContain(m.realm_review_retry_page());
      expect(host.textContent).not.toContain(m.realm_review_empty());
      await click(m.realm_review_restart());
      identity(host.querySelector('li')!);
    }
    const failedCursor = 'expired.signed.cursor';
    const recoveryReads: unknown[] = [];
    const recoveryApprovals: RealmClaimApprovalInput[] = [];
    await mount({
      initial: { kind: 'ready', page: { claimRequests: [], next: failedCursor } },
      adapter: {
        read: async (input) => {
          recoveryReads.push(input);
          return recoveryReads.length < 3 ? { kind: 'unavailable' } : empty;
        },
        approve: async (input) => {
          recoveryApprovals.push(input);
          return { kind: 'unavailable' };
        },
      },
    });
    await act(async () => {
      pageButton(host, 'next')!.click();
      await tick();
    });
    await click(m.realm_review_retry_page());
    expect(recoveryReads).toEqual([
      { realmId: reviewRequest.realmId, cursor: failedCursor },
      { realmId: reviewRequest.realmId, cursor: failedCursor },
    ]);
    expect(window.document.activeElement).toBe(button(m.realm_review_retry_page()));
    await click(m.realm_review_restart());
    expect(recoveryReads).toEqual([
      { realmId: reviewRequest.realmId, cursor: failedCursor },
      { realmId: reviewRequest.realmId, cursor: failedCursor },
      { realmId: reviewRequest.realmId },
    ]);
    expect(window.document.activeElement).toBe(host.querySelector('h2'));
    expect(recoveryApprovals).toHaveLength(0);

    await mount(reviewExample('empty'));
    expect(host.textContent).toContain(m.realm_review_empty());
    expect(host.textContent).not.toContain(m.realm_review_sparse());
    expect(pageButton(host, 'next')).toBeUndefined();

    for (const kind of ['unavailable', 'denied', 'signed-out', 'closed'] as const) {
      await mount({ initial: { kind }, adapter: reviewExample('denied').adapter });
      noIdentity();
    }
    await mount({ ...observed('pending'), ready: false });
    noIdentity();
    const loading = deferred<RealmClaimReviewRead>();
    let loadingReads = 0;
    await mount({
      initial: pendingReview,
      load: true,
      adapter: {
        read: () => {
          loadingReads++;
          return loading.promise;
        },
        approve: reviewExample('denied').adapter.approve,
      },
    });
    expect(host.querySelector('article')?.getAttribute('aria-busy')).toBe('true');
    expect(host.textContent).toContain(m.realm_review_working());
    noIdentity();
    expect(loadingReads).toBe(1);
    await act(async () => {
      loading.resolve({ kind: 'denied' });
      await tick();
    });
    expect(host.textContent).toContain(m.realm_review_denied());
    noIdentity();

    const success = observed('success');
    await mount(success);
    await click(m.realm_review_review());
    await click(m.realm_review_confirm());
    expect(host.querySelector('[role="status"][aria-labelledby$="-receipt"]') === window.document.activeElement).toBe(
      true,
    );
    expect(success.approvals).toHaveLength(1);
    expect(success.reads).toHaveLength(2);
    const receipt = host.querySelector('article[aria-labelledby$="-receipt"]')!;
    expect(receipt.querySelector('h3')?.textContent).toContain(m.realm_review_success());
    identity(receipt);
    expect(receipt.querySelector(`time[datetime="${reviewRequest.orphanedAt}"]`)).not.toBeNull();
    expect(receipt.querySelector('time[datetime="2026-10-31T10:05:00.000Z"]')).not.toBeNull();
    await references(receipt);
    await click(m.realm_review_review_current());
    expect(host.querySelector('[role="status"][aria-labelledby$="-receipt"]')).toBeNull();
    expect(success.reads).toHaveLength(2);
    expect(success.approvals).toHaveLength(1);

    const uncertain = observed('uncertain');
    await mount(uncertain);
    await click(m.realm_review_review());
    await click(m.realm_review_confirm());
    expect(window.document.activeElement).toBe(button(m.realm_review_inspect_original()));
    expect(host.textContent).toContain(m.realm_review_uncertain());
    noIdentity();
    await act(async () => {
      await tick();
    });
    expect(uncertain.approvals).toHaveLength(1);
    await click(m.realm_review_inspect_original());
    expect(uncertain.approvals).toHaveLength(1);
    await click(m.realm_review_retry());
    expect(uncertain.approvals).toEqual([uncertain.approvals[0]!, uncertain.approvals[0]!]);
    expect(uncertain.reads).toHaveLength(3);
    expect(host.textContent).toContain(m.realm_review_success());
    expect(host.querySelector('[role="status"][aria-labelledby$="-receipt"]') === window.document.activeElement).toBe(
      true,
    );

    const conflict = observed('conflict');
    await mount(conflict);
    await click(m.realm_review_review());
    await click(m.realm_review_confirm());
    expect(host.textContent).toContain(m.realm_review_conflict());
    expect(window.document.activeElement).toBe(host.querySelector('[role="alert"]'));
    noIdentity();
    await click(m.realm_review_refresh());
    expect(button(m.realm_review_review()).disabled).toBe(true);
    await click(m.realm_review_review_current());
    expect(button(m.realm_review_review()).disabled).toBe(false);
    expect(conflict.approvals).toHaveLength(1);

    await mount({
      initial: pendingReview,
      adapter: { read: reviewExample('pending').adapter.read, approve: reviewExample('denied').adapter.approve },
    });
    await click(m.realm_review_review());
    await click(m.realm_review_confirm());
    expect(host.textContent).toContain(m.realm_review_denied());
    expect(window.document.activeElement?.textContent).toContain(m.realm_review_denied());
    noIdentity();

    const firstReadback = deferred<RealmClaimReviewRead>();
    const approved = observed('success');
    const exact = { realmId: reviewRequest.realmId, inspectRequestId: reviewRequest.requestId };
    await mount({
      initial: pendingReview,
      adapter: {
        read: async (input) => {
          if (approved.reads.length !== 1) return approved.adapter.read(input);
          approved.reads.push(input);
          return firstReadback.promise;
        },
        approve: approved.adapter.approve,
      },
    });
    await click(m.realm_review_review());
    await click(m.realm_review_confirm());
    const accepted = host.querySelector('article[aria-labelledby$="-receipt"]')!;
    expect(accepted.textContent).toContain(m.realm_review_refreshing_queue());
    expect(accepted.textContent).not.toContain(m.realm_review_refresh_after_approval());
    expect(approved.reads).toEqual([exact, exact]);
    await act(async () => {
      firstReadback.resolve({ kind: 'unavailable' });
      await tick();
    });
    expect(host.textContent).toContain(m.realm_review_refresh_after_approval());
    expect(host.querySelector('[role="status"][aria-labelledby$="-receipt"]') === window.document.activeElement).toBe(
      true,
    );
    identity(accepted);
    for (const value of [reviewRequest.realmId, reviewRequest.requestId]) {
      expect(accepted.textContent).toContain(shortenIdentifier(value));
      expect(accepted.textContent).not.toContain(value);
    }
    await click(m.realm_review_refresh());
    expect(approved.reads).toEqual([exact, exact, exact]);
    expect(approved.approvals).toHaveLength(1);
    expect(window.document.activeElement?.getAttribute('role')).toBe('status');
    expect(host.textContent).toContain(m.realm_review_success());
    identity(host.querySelector('article[aria-labelledby$="-receipt"]')!);
    expect(fetches).not.toHaveBeenCalled();

    const caller = createRealmClaimCallerLifetime(() => true);
    const settlement = deferred<RealmClaimApprovalResult>();
    let input: RealmClaimApprovalInput | undefined;
    const retiredSuccess = reviewExample('success');
    await mount({
      initial: pendingReview,
      lifetime: caller,
      adapter: {
        read: async () => inspection,
        approve: (value) => {
          input = value;
          return settlement.promise;
        },
      },
    });
    await click(m.realm_review_review());
    await click(m.realm_review_confirm());
    caller.retire();
    await act(async () => {
      settlement.resolve(await retiredSuccess.adapter.approve(input!));
      await tick();
    });
    expect(host.querySelector('[role="status"][aria-labelledby$="-receipt"]')).toBeNull();
  } finally {
    if (root) await act(async () => root!.unmount());
    fetches.mockRestore();
    host.remove();
    window.happyDOM.abort();
    setLocale(previousLocale, { reload: false });
    restoreDomGlobals();
  }
});
