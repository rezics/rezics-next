import { pageButton } from './support/visited-page';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { afterAll, expect, mock, test } from 'bun:test';
import { act, createElement as h, StrictMode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import type { ContributionAddress, ContributionCommand } from '../src/features/catalogue/contribution-lifecycle';
import type { ProposalRecoveryRead, ProposalRecoveryRequest } from '../src/features/catalogue/proposal-recovery';
import { installPostReadingDom } from './post-reading-dom';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const { window, restore } = installPostReadingDom();
afterAll(restore);

test('the directory restores the exact labelled proposal found after a sparse private page', async () => {
  const { contributionFixture } = await import('../src/kernel/fake/contribution-lifecycle');
  const fixture = contributionFixture('ready', 'en', { admitInitialWithdrawal: true });
  const deleted = await fixture.transport.change({
    ...fixture.address,
    operation: 'delete',
    key: '00000000-0000-4000-8000-000000000009',
  });
  expect(deleted.ok && deleted.current.candidate).toBe('deleted');
  fixture.calls.length = 0;
  const accountId = '00000000-0000-4000-8000-000000000001';
  const csrfToken = 'A'.repeat(22);
  const cursor = 'native:+/sparse';
  const proposal = {
    subject: fixture.address.id,
    subjectLabel: 'The withdrawn Edition',
    candidate: fixture.address.candidate,
    property: fixture.address.property,
    deletedAt: '2026-12-01T10:00:00Z',
    purgeAfter: '2026-12-31T10:00:00Z',
  };
  type Call<Input> = { data: Input & { expectedReader: string }; headers: HeadersInit };
  const lists: Call<ProposalRecoveryRequest>[] = [];
  const reads: Call<ContributionAddress>[] = [];
  const commands: Call<ContributionCommand>[] = [];
  const inspections: Call<{ id: string }>[] = [];
  let concealed = false;
  mock.module('../src/features/catalogue/profile-correction-actions', () => ({
    loadProfileCorrectionActions: async (call: Call<{ id: string }>) => {
      inspections.push(call);
      if (inspections.length === 2) throw new Error('Comparison advice unavailable');
      if (inspections.length === 4)
        return { subject: { state: 'unavailable', reason: 'not-found' }, context: { state: 'available', actions: [] } };
      return {
        subject: {
          state: 'available',
          actions:
            inspections.length === 3 ? [] : [{ action: 'subject:read', operations: ['subject.list_candidates'] }],
        },
        context: { state: 'available', actions: [] },
      };
    },
  }));
  mock.module('../src/features/catalogue/proposal-recovery-actions', () => ({
    readOwnWithdrawnProposals: async (call: Call<ProposalRecoveryRequest>): Promise<ProposalRecoveryRead> => {
      lists.push(call);
      if (lists.length === 1) return { kind: 'ready', proposals: [], next: cursor, session: 'directory-first' };
      if (lists.length === 2) return { kind: 'unavailable' };
      if (lists.length === 3) return { kind: 'ready', proposals: [proposal], next: null, session: 'directory-second' };
      if (lists.length === 4)
        return { kind: 'ready', proposals: [proposal], next: null, session: 'contribution-session' };
      return { kind: 'ready', proposals: [], next: null, session: 'directory-after-restore' };
    },
  }));
  mock.module('../src/features/catalogue/contribution-lifecycle-actions', () => ({
    rereadOwnContribution: (call: Call<ContributionAddress>) => {
      reads.push(call);
      if (concealed) return { subject: 'unavailable', candidate: 'unconfirmed', selected: null };
      return fixture.transport.read(call.data);
    },
    changeOwnContribution: (call: Call<ContributionCommand>) => {
      commands.push(call);
      return fixture.transport.change(call.data);
    },
  }));
  const { createRoot } = await import('react-dom/client');
  const { ProposalRecoveryDirectory } = await import('../src/features/catalogue/proposal-recovery-view');
  const { SettingsSessionContext, SettingsSessionOwner } = await import('../src/settings/settings-session-owner');
  const { sessionQuery } = await import('../src/session/query');
  const { browserObservation } = await import('../src/session');
  const { m } = await import('../src/paraglide/messages.js');
  const { subjectHref } = await import('../src/subject/subject-href');
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: accountId, csrfToken });
  const owner = new SettingsSessionOwner(client, csrfToken, accountId);
  // A reader can enter with the document session already observed.
  const releaseObservation = browserObservation(client).subscribe(() => {});
  const releaseOwner = owner.mount();
  const host = window.document.createElement('main') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const o = { locale: 'en' } as const;
  const button = (scope: ParentNode, label: string) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.trim() === label);
  const until = async <T,>(read: () => T | undefined) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      const value = read();
      if (value) return value;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
    throw new Error('Expected the mounted recovery control or result');
  };
  const click = (node: HTMLElement) => act(async () => node.click());
  try {
    await act(async () =>
      root.render(
        h(
          QueryClientProvider,
          { client },
          h(
            SettingsSessionContext.Provider,
            { value: owner },
            h(ProposalRecoveryDirectory, { accountId, csrfToken, locale: 'en' }),
          ),
        ),
      ),
    );
    const region = host.querySelector('section');
    expect(region?.getAttribute('aria-label')).toBe(m.proposal_recovery_title({}, o));
    expect(host.textContent).not.toContain(m.proposal_recovery_title({}, o));
    expect(button(host, m.proposal_recovery_find({}, o))).toBeUndefined();
    expect(lists).toHaveLength(1);
    expect(lists[0]?.data).toEqual({ expectedReader: accountId });
    expect(new Headers(lists[0]?.headers).get('x-csrf-token')).toBe(csrfToken);
    expect(host.textContent).toContain(m.proposal_recovery_empty_page({}, o));
    await click(await until(() => pageButton(host, 'next', o)));
    expect(lists[1]?.data).toEqual({ expectedReader: accountId, cursor, session: 'directory-first' });
    expect(new Headers(lists[1]?.headers).get('x-csrf-token')).toBe(csrfToken);
    expect(host.textContent).toContain(m.proposal_recovery_unavailable({}, o));
    expect(button(host, m.settings_managed_first_page({}, o))).toBeDefined();
    await click(await until(() => button(host, m.contribution_retry({}, o))));
    expect(lists[2]?.data).toEqual(lists[1]?.data);
    expect(host.textContent).toContain(proposal.subjectLabel);
    expect(host.textContent).not.toContain(proposal.subject);
    const { fallbackFieldName } = await import('../src/features/catalogue/field-name');
    expect(host.textContent).toContain(fallbackFieldName(proposal.property, o.locale));
    expect(host.textContent).toContain(shortenIdentifier(proposal.candidate));
    expect(host.querySelector('h2')?.textContent).toBe(proposal.subjectLabel);
    expect([...host.querySelectorAll('time')].map((node) => node.dateTime)).toEqual([
      proposal.purgeAfter,
      proposal.deletedAt,
    ]);
    expect(reads).toHaveLength(0);
    expect(commands).toHaveLength(0);

    await click(await until(() => button(host, m.proposal_recovery_review({}, o))));
    expect(reads[0]?.data).toEqual({
      id: proposal.subject,
      candidate: proposal.candidate,
      property: proposal.property,
      session: 'directory-second',
      expectedReader: accountId,
    });
    const canRestore = () => {
      const control = button(host, m.contribution_restore({}, o));
      return control?.disabled === false ? control : undefined;
    };
    await until(canRestore);
    expect(inspections).toHaveLength(0);
    expect(host.querySelector('a')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('h2'));
    await click(await until(() => button(host, m.proposal_recovery_close({}, o))));
    expect(lists[3]?.data).toEqual({ expectedReader: accountId, cursor, session: 'contribution-session' });
    const review = await until(() => button(host, m.proposal_recovery_review({}, o)));
    expect(document.activeElement).toBe(review);
    expect(commands).toHaveLength(0);
    await click(review);
    await click(await until(canRestore));
    expect(button(host, m.proposal_recovery_close({}, o))?.disabled).toBe(true);
    const dialog = await until(() => document.querySelector<HTMLElement>('[role="alertdialog"]') ?? undefined);
    await click(await until(() => button(dialog, m.contribution_confirm({}, o))));
    await until(() => (host.textContent?.includes(m.contribution_restored({}, o)) ? host : undefined));
    expect(commands).toHaveLength(1);
    expect(commands[0]?.data).toMatchObject({
      id: proposal.subject,
      candidate: proposal.candidate,
      property: proposal.property,
      operation: 'restore',
      expectedReader: accountId,
    });
    expect(fixture.calls.map(({ method }) => method)).toEqual(['GET', 'GET', 'POST', 'GET']);
    expect(fixture.calls[2]?.key).toBe(commands[0]?.data.key ?? null);
    expect(button(host, m.contribution_withdraw({}, o))).toBeUndefined();
    const subject = subjectHref({ id: proposal.subject, label: proposal.subjectLabel }, 'en').href;
    const query = new URLSearchParams({ reviewProperty: proposal.property, candidate: proposal.candidate });
    const reviewLink = () =>
      [...host.querySelectorAll('a')].find((node) => node.textContent === m.correction_review({}, o));
    expect((await until(reviewLink)).getAttribute('href')).toBe(`${subject}/edit?${query}`);
    expect(inspections[0]?.data).toEqual({ id: proposal.subject, expectedReader: accountId });
    expect(new Headers(inspections[0]?.headers).get('x-csrf-token')).toBe(csrfToken);
    expect(host.textContent).toContain(m.contribution_unselected({}, o));
    expect(host.textContent).not.toContain(m.proposal_recovery_deadline({}, o));

    const refresh = async () => {
      const control = await until(() => {
        const current = button(host, m.contribution_refresh({}, o));
        return current?.disabled === false ? current : undefined;
      });
      await click(control);
    };
    await refresh();
    await until(() => (host.textContent?.includes(m.rwproposalback_retry({}, o)) ? host : undefined));
    expect(reviewLink()).toBeUndefined();
    expect(host.querySelector('a')?.getAttribute('href')).toBe(subject);
    await refresh();
    await until(() => (host.textContent?.includes(m.rwproposalback_denied({}, o)) ? host : undefined));
    expect(reviewLink()).toBeUndefined();
    await refresh();
    await until(() => (host.textContent?.includes(m.rwproposalback_retry({}, o)) ? host : undefined));
    expect(host.querySelector('a')).toBeNull();
    await refresh();
    expect((await until(reviewLink)).getAttribute('href')).toBe(`${subject}/edit?${query}`);
    concealed = true;
    await refresh();
    await until(() => (host.textContent?.includes(m.contribution_candidate_unconfirmed({}, o)) ? host : undefined));
    expect(host.querySelector('a')).toBeNull();
    expect(inspections).toHaveLength(5);
    expect(commands).toHaveLength(1);

    await click(await until(() => button(host, m.proposal_recovery_close({}, o))));
    expect(lists[4]?.data).toEqual({ expectedReader: accountId, cursor, session: 'contribution-session' });
    expect(document.activeElement).toBe(region);
    expect(host.textContent).not.toContain(proposal.subjectLabel);
    expect(host.textContent).toContain(m.proposal_recovery_empty({}, o));
  } finally {
    await act(async () => root.unmount());
    releaseOwner();
    releaseObservation();
    client.clear();
    host.remove();
  }
});

test('a standalone directory reads once in StrictMode and never reopens on a replacement session', async () => {
  const accountId = '00000000-0000-4000-8000-000000000001';
  const otherAccount = '00000000-0000-4000-8000-000000000002';
  const csrfToken = 'A'.repeat(22);
  const session = { state: 'signed-in', subject: accountId, csrfToken } as const;
  const pending = Promise.withResolvers<ProposalRecoveryRead>();
  const attempts: (ProposalRecoveryRequest & { expectedReader: string })[] = [];
  mock.module('../src/features/catalogue/proposal-recovery-actions', () => ({
    readOwnWithdrawnProposals: ({ data }: { data: ProposalRecoveryRequest & { expectedReader: string } }) => {
      attempts.push(data);
      return pending.promise;
    },
  }));
  const { createRoot } = await import('react-dom/client');
  const { ProposalRecoveryDirectory } = await import('../src/features/catalogue/proposal-recovery-view');
  const { sessionQuery } = await import('../src/session/query');
  const { m } = await import('../src/paraglide/messages.js');
  const o = { locale: 'en' } as const;
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, session);
  const host = document.createElement('main');
  const title = document.createElement('h1');
  title.tabIndex = -1;
  title.textContent = m.proposal_recovery_title({}, o);
  document.body.append(title, host);
  title.focus();
  const root = createRoot(host);
  const render = (key: string, reader: string, token: string | null) =>
    act(async () => {
      root.render(
        h(
          StrictMode,
          null,
          h(
            QueryClientProvider,
            { client },
            h(ProposalRecoveryDirectory, { key, accountId: reader, csrfToken: token, locale: 'en' }),
          ),
        ),
      );
    });
  const expectClosed = () => {
    expect(host.textContent).toContain(m.rwdirectoryfix_unavailable({}, o));
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/my/withdrawn-proposals');
    expect(host.querySelector('button')).toBeNull();
  };
  try {
    await render('no-token', accountId, null);
    expectClosed();
    await render('wrong-reader', otherAccount, csrfToken);
    expectClosed();
    expect(attempts).toHaveLength(0);

    await render('direct', accountId, csrfToken);
    await render('direct', accountId, csrfToken);
    expect(document.activeElement).toBe(title);
    expect(attempts).toEqual([{ expectedReader: accountId }]);
    expect(host.textContent).toContain(m.contribution_loading({}, o));
    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, { ...session, subject: otherAccount });
      client.setQueryData(sessionQuery.queryKey, session);
    });
    expectClosed();
    await act(async () => {
      pending.resolve({ kind: 'ready', proposals: [], next: 'private-page', session: 'private-session' });
      await pending.promise;
    });
    expectClosed();
    expect(host.textContent).not.toContain(m.proposal_recovery_empty_page({}, o));
    expect(attempts).toHaveLength(1);

    await render('new-visit', accountId, csrfToken);
    expect(host.textContent).toContain(m.proposal_recovery_empty_page({}, o));
    expect(attempts).toEqual([{ expectedReader: accountId }, { expectedReader: accountId }]);
    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, { ...session, subject: otherAccount });
    });
    await render('new-visit', otherAccount, csrfToken);
    expectClosed();
    expect(attempts).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
    title.remove();
    host.remove();
    client.clear();
  }
});
