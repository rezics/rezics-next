import { installReactGlobals } from './support/dom-globals.ts';
import { expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import type { StaffRead } from '../src/staff/directory/actions';
import { m } from '../src/paraglide/messages.js';
import { privateReaderFingerprint } from '../src/moderation/private-reader-origin';

test('staff links are removed on session replacement and a late reply cannot revive them', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/platform/staff' });
  const restoreDomGlobals = installReactGlobals(
    window,
    {
      location: window.location,
      HTMLButtonElement: window.HTMLButtonElement,
    },
    { preserveWritability: true },
  );
  const { StaffWorkspace } = await import('../src/staff/workspace');
  const { StaffDirectory } = await import('../src/staff/navigation');
  const { StaffToolsFrame } = await import('../src/staff/page');
  const { createRoot } = await import('react-dom/client');
  const node = window.document.createElement('div');
  window.document.body.append(node);
  const root = createRoot(node as unknown as HTMLDivElement);
  const client = new QueryClient();
  const session = { state: 'signed-in', subject: 'reviewer-one', csrfToken: 'token-one' };
  client.setQueryData(['session'], session);
  const calls: { signal: AbortSignal; resolve: (value: StaffRead) => void }[] = [];
  const read = (signal: AbortSignal) => new Promise<StaffRead>((resolve) => calls.push({ signal, resolve }));
  const origin = { subject: session.subject, csrfFingerprint: await privateReaderFingerprint(session.csrfToken) };
  const result = {
    origin,
    duties: {
      accounts: { state: 'denied' as const },
      audit: { state: 'denied' as const },
      claims: { state: 'denied' as const },
      permissions: { state: 'denied' as const },
      moderation: { state: 'permitted' as const, validUntil: Date.now() + 60_000, destination: 'workbench' as const },
      catalogue: { state: 'denied' as const },
      verification: { state: 'denied' as const },
      imports: { state: 'permitted' as const, validUntil: Date.now() + 60_000, destination: 'imports' as const },
      publication: { state: 'denied' as const },
      exposure: { state: 'unavailable' as const },
    },
  };
  const settle = async (count: number) => {
    const deadline = Date.now() + 3_000;
    while (calls.length < count && Date.now() < deadline) await Bun.sleep(5);
    expect(calls).toHaveLength(count);
  };
  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <StaffWorkspace read={read}>
            <StaffToolsFrame address={{}}>
              <StaffDirectory />
            </StaffToolsFrame>
          </StaffWorkspace>
        </QueryClientProvider>,
      );
    });
    await settle(1);
    await act(async () => calls[0]!.resolve(result));
    const moderation = () => node.querySelector('a[href$="/moderation/workbench"]');
    const imports = () => node.querySelector('a[href$="/imports/review"]');
    const exposure = () => node.querySelector('a[href$="/platform/exposure"]');
    expect(node.querySelector('a[href$="/accounts"]')).not.toBeNull();
    const tasks = () => node.querySelector('a[href$="staff?view=tasks"]');
    expect(tasks()).not.toBeNull();
    expect(moderation()).not.toBeNull();
    expect(imports()).not.toBeNull();
    expect(node.textContent).toContain(m.rw_staff_workbench());
    expect(node.textContent).toContain(m.rw_staff_reviews());
    expect(node.textContent).not.toContain(m.rw_staff_platform());
    expect(node.textContent).not.toContain(m.rw_staff_exposure());
    expect(node.textContent).not.toContain(session.subject);
    expect(node.textContent).toContain(m.staff_tools_unavailable());
    expect(exposure()).toBeNull();
    expect(node.querySelector('a[href$="/review/account-verifications"]')).toBeNull();

    await act(async () => {
      client.setQueryData(['session'], { ...session });
    });
    expect(moderation()).toBeNull();
    expect(imports()).toBeNull();
    expect(tasks()).toBeNull();
    await settle(2);
    await act(async () => {
      client.setQueryData(['session'], { ...session, subject: 'reviewer-two' });
    });
    expect(calls[1]!.signal.aborted).toBe(true);
    await act(async () => calls[1]!.resolve(result));
    expect(moderation()).toBeNull();
    expect(imports()).toBeNull();

    await settle(3);
    await act(async () => calls[2]!.resolve(result));
    expect(moderation()).toBeNull();

    const retry = node.querySelector('button');
    expect(retry).not.toBeNull();
    await act(async () => retry!.click());
    await settle(4);
    await act(async () =>
      calls[3]!.resolve({
        origin: { ...origin, subject: 'reviewer-two' },
        duties: {
          ...result.duties,
          moderation: { state: 'denied' },
          catalogue: { ...result.duties.moderation, destination: 'catalogue' },
          imports: { ...result.duties.imports, validUntil: Date.now() - 1 },
          publication: { state: 'permitted', validUntil: Date.now() + 60_000, destination: 'publication' },
          exposure: { state: 'permitted', validUntil: Date.now() + 60_000, destination: 'exposure' },
        },
      }),
    );
    expect(moderation()).toBeNull();
    expect(imports()).toBeNull();
    expect(exposure()).not.toBeNull();
    expect(node.querySelector('a[href$="/moderation/catalogue"]')).not.toBeNull();
    expect(node.querySelector('a[href$="/catalogue/definitions/publish"]')).not.toBeNull();
    expect(node.textContent).toContain(m.rw_staff_platform());
    const existing = exposure();
    const refresh = node.querySelector('button')!;
    await act(async () => {
      refresh.focus();
      refresh.click();
    });
    await settle(5);
    expect(exposure()).toBe(existing);
    expect(node.textContent).toContain(m.staff_tools_loading());
    expect(refresh.getAttribute('aria-disabled')).toBe('true');
    const denied = { state: 'denied' } as const;
    await act(async () =>
      calls[4]!.resolve({
        origin: { ...origin, subject: 'reviewer-two' },
        duties: {
          accounts: denied,
          audit: denied,
          claims: denied,
          permissions: denied,
          moderation: denied,
          catalogue: denied,
          imports: denied,
          verification: denied,
          publication: denied,
          exposure: denied,
        },
      }),
    );
    expect(node.querySelector('section a')).toBeNull();
    expect(node.querySelector('button')).toBeNull();
    expect(node.textContent).toContain(m.staff_tools_empty());
    expect(node.textContent).not.toContain(m.staff_tools_unavailable());
    expect(node.textContent).not.toContain(m.rw_staff_platform());
    expect(window.document.activeElement).toBe(node.querySelector('h1'));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    restoreDomGlobals();
    await window.happyDOM.close();
  }
});
