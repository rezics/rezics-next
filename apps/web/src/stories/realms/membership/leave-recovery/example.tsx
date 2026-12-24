import type { StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { RealmMembership } from '../../../../community/realm-membership';
import { interfaceRealmId } from '../../../../kernel/fake/realm-home-interface';
import realm from '../../../../kernel/recorded/realm.json';
import { m } from '../../../../paraglide/messages.js';
import { PatternStory } from '../../../page';
import { withCommunityCurrentClaim } from '../../claims/community-current-claim';

type Scenario = 'owner-required' | 'generic-refusal' | 'access-denied' | 'uncertain-retry' | 'accepted-pending';
const recordedId = realm.realm.realmId;

export function RealmLeaveExample() {
  return (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <RealmMembership
        realm={{ id: recordedId, visibility: 'public', viewer: null }}
        returnTo="/realms/by-address/quiet-novel-club"
      />
    </PatternStory>
  );
}

/** Constructed native failure/acceptance envelopes around the real controller and recorded home.
 * A same-subject retry keeps its original key and CSRF token after current standing is re-read. No grant, transfer or
 * successful leave is fabricated. These stories do not prove native guard binding.
 */
export function leaveRecoveryStory(scenario: Scenario): Pick<StoryObj, 'beforeEach' | 'play'> {
  const routed = scenario !== 'accepted-pending' && scenario !== 'access-denied';
  const realmId = routed ? interfaceRealmId : recordedId;
  const keys: (string | null)[] = [];
  let accessReads = 0;

  return {
    beforeEach: () => {
      keys.length = 0;
      accessReads = 0;

      const previous = globalThis.fetch;
      const currentClaim = withCommunityCurrentClaim(previous);
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input), 'http://rezics.local');
        if (url.origin !== 'http://kernel.local') return previous(input, init);
        const request = new Request(input, init);
        const problem = (owner: boolean) => ({
          type: `https://rezics.com/problems/${owner ? 'realm_last_owner' : 'forbidden'}`,
          title: owner ? 'Realm Ownership Transfer Required' : 'Forbidden',
          code: owner ? 'realm_last_owner' : 'forbidden',
          status: owner ? 409 : 403,
          retryable: false,
          effect_status: 'not_applied',
          request_id: 'constructed-leave-response',
        });
        if (url.pathname === `/v1/realms/${realmId}/membership` && request.method === 'DELETE') {
          keys.push(request.headers.get('idempotency-key'));
          if (scenario === 'uncertain-retry' && keys.length === 1) throw new Error('Constructed lost response');
          if (scenario === 'accepted-pending' || scenario === 'uncertain-retry')
            return Response.json({ workflowId: 'constructed-pending-workflow' }, { status: 202 });
          const body = problem(scenario !== 'generic-refusal');
          return Response.json(body, { status: body.status });
        }
        if (url.pathname === `/v1/realms/${realmId}/members/me`) {
          return Response.json({ state: 'member', since: null });
        }
        if (url.pathname === '/v1/grants' && url.searchParams.get('resourceId') === realmId) {
          accessReads++;
          return Response.json(problem(false), { status: 403 });
        }
        return currentClaim(input, init);
      }) as typeof fetch;
      return () => {
        globalThis.fetch = previous;
      };
    },
    play: async ({ canvasElement }) => {
      const view = within(canvasElement);
      const membership = within(await view.findByRole('region', { name: m.realm_membership_label() }));
      if (routed) {
        // The session-bound Home replaces the initial controls as follow advice arrives.
        const joined = await waitFor(async () => {
          const trigger = view.getByRole('button', { name: m.realm_joined() });
          await expect(trigger.closest('[data-slot="follow-control"]')).toHaveAttribute('aria-busy', 'false');
          await expect(trigger).toBeEnabled();
          return trigger;
        });
        joined.focus();
        await userEvent.keyboard('{Enter}');
        const document = canvasElement.ownerDocument;
        const phone = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
        const menu = await within(document.body).findByRole(phone ? 'dialog' : 'menu');
        await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
        const leave = await within(menu).findByRole(phone ? 'button' : 'menuitem', { name: m.realm_leave() });
        await userEvent.click(leave);
        if (scenario === 'uncertain-retry') {
          await view.findByText(m.realm_membership_command_uncertain());
          await expect(keys).toHaveLength(1);
          await userEvent.click(view.getByRole('button', { name: m.realm_membership_command_retry() }));
          await view.findByText(m.realm_membership_still_pending());
          await expect(keys).toHaveLength(2);
          await expect(keys[0]).toBeTruthy();
          await expect(keys[1]).toBe(keys[0]);
        } else {
          await view.findByText(
            scenario === 'owner-required' ? m.realm_leave_owner_required() : m.realm_leave_owner_policy(),
          );
          await expect(view.queryByRole('button', { name: m.realm_membership_command_retry() })).toBeNull();
          await expect(keys).toHaveLength(1);
        }
        return;
      }
      const leave = await membership.findByRole('button', { name: m.realm_leave() });
      await waitFor(() => expect(leave).toBeEnabled());
      await userEvent.click(leave);
      if (scenario === 'accepted-pending') {
        await membership.findByText(m.realm_state_pending());
        await membership.findByText(m.realm_membership_still_pending(), {}, { timeout: 8000 });
        await expect(view.queryByRole('region', { name: m.realm_leave_recovery_label() })).toBeNull();
        await expect(keys).toHaveLength(1);
        return;
      }
      const recovery = within(await view.findByRole('region', { name: m.realm_leave_recovery_label() }));
      await recovery.findByText(m.realm_leave_owner_required());
      await expect(membership.queryByRole('button', { name: m.realm_leave() })).toBeNull();
      const before = accessReads;
      await userEvent.click(recovery.getByRole('button', { name: m.realm_leave_review_access() }));
      await waitFor(() => expect(accessReads).toBe(before + 1));
      await recovery.findByText(m.realm_leave_access_note());
      await expect(recovery.queryByRole('link')).toBeNull();
      await expect(keys).toHaveLength(1);
    },
  };
}
