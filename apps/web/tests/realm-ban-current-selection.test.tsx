import { pageButton } from './support/visited-page';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { installReactGlobals } from './support/dom-globals.ts';
import { realmBanEpisodeFixture } from './helpers/realm-ban-episode';
import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { admitRealmBanCurrent, unavailableRealmBanCurrent } from '../src/community/realm-ban-current';
import { RealmBanCurrentObservationView } from '../src/community/realm-ban-current-control';
import { m } from '../src/paraglide/messages.js';
import type { BanWriteInput, BanWriteResult } from '../src/community/realm-bans';

const input = Object.freeze({ realmId: 'realm', accountId: 'account', cursor: 'opaque-frontier' });
const ban = { accountId: input.accountId, actor: null, at: '2026-11-02T14:05:00Z', reason: 'Actual reason\nFull text' };

test('exact observations bind the Realm, selected account and unchanged frontier; failures never establish absence', async () => {
  for (const other of [
    { ...input, realmId: 'replacement' },
    { ...input, accountId: 'replacement' },
    { ...input, cursor: 'replacement' },
    { realmId: input.realmId, accountId: input.accountId },
  ]) {
    expect(admitRealmBanCurrent(input, { state: 'absent', input: other })).toEqual({ state: 'unavailable' });
    expect(admitRealmBanCurrent(input, { state: 'current', input: other, ban })).toEqual({ state: 'unavailable' });
  }
  expect(admitRealmBanCurrent(input, { state: 'current', input, ban: { ...ban, accountId: 'other' } })).toEqual({
    state: 'unavailable',
  });
  for (const state of ['forbidden', 'unavailable', 'signed-out', 'closed'] as const)
    expect(admitRealmBanCurrent(input, { state })).toEqual({ state });
  expect(await unavailableRealmBanCurrent(input)).toEqual({ state: 'unavailable' });
  const current = admitRealmBanCurrent(input, { state: 'current', input, ban });
  expect(current.state).toBe('current');
  if (current.state !== 'current') throw new Error('Expected current episode');
  ban.reason = 'Later replacement';
  expect(current.ban.reason).toBe('Actual reason\nFull text');
  expect(Object.isFrozen(current.ban)).toBe(true);
  expect(Object.isFrozen(current.input)).toBe(true);
  const replacement = admitRealmBanCurrent(input, {
    state: 'current',
    input,
    ban: { ...ban, at: '2026-11-03T10:00:00Z' },
  });
  expect(replacement).not.toEqual(current);
  expect(current.input.cursor).toBe('opaque-frontier');
});

test('selected current facts and operational absence do not claim a definitive command or removal completion', () => {
  const observation = { state: 'current' as const, input, ban: { ...ban, reason: 'Displayed reason' } };
  const html = renderToStaticMarkup(createElement(RealmBanCurrentObservationView, { observation }));
  expect(html).toContain('Displayed reason');
  expect(html).toContain('2026-11-02 14:05:00 UTC');
  expect(html).toContain(m.realm_bans_moderator_erased());
  expect(html).toContain(m.realm_bans_active());
  expect(html).not.toContain('realm-ban-outcome');
  const absent = admitRealmBanCurrent(input, { state: 'absent', input });
  if (absent.state !== 'absent') throw new Error('Expected admitted absence');
  const absence = renderToStaticMarkup(createElement(RealmBanCurrentObservationView, { observation: absent }));
  expect(absence).toContain(m.realm_bans_inspect_absent());
  expect(absence).not.toContain('Displayed reason');
  expect(absence).toContain(shortenIdentifier(input.accountId));
  expect(absence).not.toContain('realm-ban-outcome');
});

test('inspection retry retains one frozen selection and leaves the list frontier and receipts independent', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/realms/by-address/one' });
  const restoreDomGlobals = installReactGlobals(window, {
    location: window.location,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
  });
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { RealmBansControl } = await import('../src/community/realm-bans-control');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host);
  const realmId = '01a17a3b-70ea-712a-9ff7-81fc6a9381b6';
  const accountId = '01a17a3b-70ea-712a-9ff7-81fc6a938199';
  const reads: (string | undefined)[] = [];
  const inspections: import('../src/community/realm-ban-current').RealmBanCurrentInput[] = [];
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const click = async (label: string) =>
    act(async () => {
      const button = [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === label)!;
      expect(button).toBeDefined();
      button.click();
      await tick();
    });
  const edit = async (selector: string, value: string) =>
    act(async () => {
      const field = host.querySelector(selector)!;
      field.closest('details')!.open = true;
      const prototype =
        field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value);
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  try {
    await act(async () => {
      root.render(
        createElement(RealmBansControl, {
          realmId,
          ready: true,
          read: async (cursor) => {
            reads.push(cursor);
            return { state: 'ready', page: { items: [ban], next: cursor ? null : 'next-window' } };
          },
          write: async () => {
            throw new Error('Inspection must not submit a command');
          },
          inspect: async (input) => {
            inspections.push(input);
            return inspections.length === 1
              ? { state: 'unavailable' }
              : inspections.length === 2
                ? { state: 'current', input, ban: { ...ban, accountId, reason: 'Selected episode' } }
                : { state: 'absent', input };
          },
        }),
      );
      await tick();
    });
    await act(async () => {
      pageButton(host as unknown as HTMLElement, 'next')!.click();
      await tick();
    });
    const field = host.querySelector<HTMLInputElement>('input[name="inspect-account"]')!;
    field.closest('details')!.open = true;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(field, accountId);
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await click(m.realm_bans_inspect_action());
    expect(host.textContent).toContain(m.realm_bans_inspect_unavailable());
    await click(m.realm_bans_inspect_retry());
    expect(host.textContent).toContain('Selected episode');
    await click(m.realm_bans_inspect_retry());
    expect(host.textContent).toContain(m.realm_bans_inspect_absent());
    expect(host.textContent).not.toContain('Selected episode');
    expect(host.querySelector('[data-slot="realm-ban-outcome"]')).toBeNull();
    expect(inspections[0]).toEqual({ realmId, accountId, cursor: 'next-window' });
    expect(inspections.every((input) => input === inspections[0] && Object.isFrozen(input))).toBe(true);
    expect(reads).toEqual([undefined, 'next-window']);

    const exactWrites: BanWriteInput[] = [];
    let episode = realmBanEpisodeFixture(realmId, { ...ban, accountId, reason: 'Beyond-page episode' });
    let exactAccepted = false;
    await act(async () => {
      root.render(
        createElement(RealmBansControl, {
          realmId,
          ready: true,
          initial: { state: 'ready', page: { items: [ban], next: 'untouched-frontier' } },
          read: async () => ({ state: 'ready', page: { items: [], next: null } }),
          inspect: async (input) => ({ state: 'current', input, ban: episode }),
          write: async (command) => {
            exactWrites.push(command);
            return exactAccepted ? { ok: true, action: 'unban', accountId } : { ok: false, reason: 'unavailable' };
          },
        }),
      );
      await tick();
    });
    await edit('input[name="inspect-account"]', accountId);
    await click(m.realm_bans_inspect_action());
    await click(m.realm_bans_unban());
    const confirmation = () => host.querySelector('[role="group"][aria-labelledby$="-unban"]');
    expect(confirmation()?.textContent).toContain('Beyond-page episode');
    episode.reason = 'Changed after inspection';
    expect(confirmation()?.textContent).not.toContain(episode.reason);
    await act(async () => {
      const cancel = [...confirmation()!.querySelectorAll('button')].find(
        (node) => node.textContent === m.realm_bans_cancel(),
      )!;
      cancel.focus();
      cancel.click();
      await tick();
    });
    expect(confirmation()).toBeNull();
    expect(window.document.activeElement?.textContent).toBe(m.realm_bans_unban());
    await click(m.realm_bans_unban());
    episode = realmBanEpisodeFixture(realmId, { ...episode, at: '2026-11-04T16:00:00Z' });
    await click(m.realm_bans_inspect_retry());
    expect(confirmation()).toBeNull();
    expect(exactWrites).toHaveLength(0);
    await click(m.realm_bans_unban());
    expect(confirmation()?.querySelector('time')?.getAttribute('datetime')).toBe(episode.at);
    await click(m.realm_bans_confirm());
    expect(exactWrites).toHaveLength(1);
    expect(exactWrites[0]?.accountId).toBe(accountId);
    expect(exactWrites[0]?.action).toBe('unban');
    exactAccepted = true;
    await click(m.realm_bans_retry());
    expect(exactWrites).toHaveLength(2);
    expect(exactWrites[1]).toEqual(exactWrites[0]);
    expect(exactWrites.every(Object.isFrozen)).toBe(true);
    const exactReceipt = host.querySelector('[data-slot="realm-ban-outcome"]')!;
    expect(exactReceipt.querySelector('h3')?.textContent).toBe(m.realm_bans_details_lifted_heading());
    expect(exactReceipt.textContent).toContain(m.realm_bans_receipt_latest());

    const writes: BanWriteInput[] = [];
    let accepted: BanWriteResult = { ok: true, action: 'unban', accountId };
    await act(async () => {
      root.render(
        createElement(RealmBansControl, {
          realmId,
          ready: true,
          initial: {
            state: 'ready',
            page: { items: [realmBanEpisodeFixture(realmId, { ...ban, accountId })], next: null },
          },
          read: async () => ({ state: 'ready', page: { items: [], next: null } }),
          inspect: async (input) => {
            inspections.push(input);
            return {
              state: 'absent',
              input,
              account: {
                state: 'available',
                accountId,
                displayName: 'River',
                label: 'River',
                handle: 'river-east',
                destination: '/@river-east',
              },
            };
          },
          resolve: async () => ({
            state: 'ready',
            target: {
              lookupHandle: 'river',
              account: {
                id: accountId,
                kind: 'actor',
                state: 'active',
                handle: 'river',
                displayName: 'River',
                automated: false,
                operatorId: null,
              },
            },
          }),
          write: async (input) => {
            writes.push(input);
            return accepted;
          },
        }),
      );
      await tick();
    });
    await click(m.realm_bans_unban());
    await click(m.realm_bans_confirm());
    const lifted = host.querySelector('[data-slot="realm-ban-outcome"]')!;
    await click(m.realm_bans_receipt_check());
    const inspected = host.querySelector<HTMLInputElement>('input[name="inspect-account"]')!;
    expect(inspections.at(-1)).toEqual({ realmId, accountId });
    expect(inspected.closest('details')?.open).toBe(true);
    expect(host.textContent).toContain(m.realm_bans_inspect_absent());
    expect(inspected.closest('details')?.textContent).toContain('@river-east');
    expect(lifted.textContent).not.toContain('River');
    expect(lifted.textContent).not.toContain('@river-east');
    expect(host.querySelector('[data-slot="realm-ban-outcome"]')).toBe(lifted);
    await edit('input[required][maxlength="2048"]', '@river');
    await click(m.realm_bans_target_lookup());
    await click(m.realm_bans_target_select());
    await click(m.realm_bans_ban());
    accepted = { ok: false, reason: 'unavailable' };
    await click(m.realm_bans_confirm_ban());
    expect(lifted.isConnected).toBe(true);
    const at = '2026-11-04T12:00:00.000Z';
    accepted = {
      ok: true,
      action: 'ban',
      ban: { ...ban, realmId, accountId, at, expiresAt: null, workflowId: 'pending-removal' },
    };
    await click(m.realm_bans_retry());
    expect(writes[2]).toEqual(writes[1]);
    expect(writes[0]?.idempotencyKey).not.toBe(writes[1]?.idempotencyKey);
    expect(writes.every(Object.isFrozen)).toBe(true);
    expect(host.querySelectorAll('[data-slot="realm-ban-outcome"]')).toHaveLength(2);
    expect(lifted.isConnected).toBe(true);
    expect(lifted.textContent).toContain(m.realm_bans_receipt_previous());
    expect(lifted.previousElementSibling?.textContent).toContain(m.realm_bans_receipt_latest());
    expect(host.querySelector('[data-slot="realm-ban-outcome"] time')?.getAttribute('datetime')).toBe(at);
    expect(host.textContent).toContain(m.realm_bans_removal_pending());
  } finally {
    await act(async () => {
      root.unmount();
      await tick();
    });
    restoreDomGlobals();
    window.close();
  }
});
