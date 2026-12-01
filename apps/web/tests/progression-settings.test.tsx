import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import type { ContributionProgressRead } from '../src/features/engagement/progression-settings-server';

test('the mounted contribution view retires results when consent, identity or credentials change', async () => {
  const window = new Window({ url: 'https://site.test/en/settings#account' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  const account = 'test-contribution-recipient';
  const token = 'test-contribution-csrf';
  let admitted = false;
  let gateReads = 0;
  const reads: ReturnType<typeof Promise.withResolvers<ContributionProgressRead>>[] = [];
  const exposure = { ...(await import('../src/kernel/viewer-exposure')) };
  const server = { ...(await import('../src/features/engagement/progression-settings-server')) };
  const originalExposureQuery = exposure.viewerExposureQuery;
  mock.module('../src/kernel/viewer-exposure', () => ({
    ...exposure,
    viewerExposureQuery(observation: Parameters<typeof originalExposureQuery>[0]) {
      const original = originalExposureQuery(observation);
      return observation?.subject === account
        ? {
            ...original,
            queryFn: async () => {
              gateReads++;
              return { state: 'ready', subject: account, admitted: admitted ? ['contribution_progress'] : [] };
            },
          }
        : original;
    },
  }));
  mock.module('../src/features/engagement/progression-settings-server', () => ({
    contributionProgressGate: 'contribution_progress',
    readContributionProgress(input: { data: string; headers: HeadersInit; signal: AbortSignal }) {
      expect(input.data).toBe(account);
      expect(new Headers(input.headers).get('X-CSRF-Token')).toBe(token);
      expect(input.signal).toBeInstanceOf(AbortSignal);
      const request = Promise.withResolvers<ContributionProgressRead>();
      reads.push(request);
      return request.promise;
    },
  }));

  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { ContributionProgressSettings } = await import('../src/features/engagement/progression-settings');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const setViewer = (subject: string, csrfToken: string) =>
    client.setQueryData(['session'], { state: 'signed-in', subject, csrfToken });
  setViewer(account, token);
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));
  const until = async (predicate: () => boolean) => {
    const deadline = Date.now() + 2_000;
    while (!predicate() && Date.now() < deadline) await act(tick);
    expect(predicate()).toBe(true);
  };
  const changeGate = async (next: boolean) => {
    admitted = next;
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['exposure', 'viewer'] });
    });
  };
  const disclose = async (index: number, name: string) => {
    await act(async () => {
      reads[index]!.resolve({
        admission: 'admitted',
        progress: { level: 2, totalXp: 100, levelStartXp: 100, nextLevelXp: null },
        explanation: null,
        achievement: { name, status: 'complete' },
      });
    });
  };

  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <ContributionProgressSettings accountId={account} csrfToken={token} />
        </QueryClientProvider>,
      );
    });
    await until(() => gateReads > 0);
    expect(reads).toHaveLength(0);
    expect(host.innerHTML).toBe('');

    await changeGate(true);
    await until(() => reads.length === 1);
    await disclose(0, 'Private achievement');
    await until(() => host.textContent.includes('Private achievement'));
    await act(async () => {
      host.querySelector('button')!.click();
    });
    await until(() => reads.length === 2);
    expect(host.textContent).toContain('Checking contribution progress');
    expect(host.textContent).not.toContain('Private achievement');

    await changeGate(false);
    await until(() => host.innerHTML === '');
    await disclose(1, 'Revoked achievement');
    expect(host.innerHTML).toBe('');
    expect(reads).toHaveLength(2);

    await changeGate(true);
    await until(() => reads.length === 3);
    await act(async () => {
      setViewer('test-other-account', 'test-other-csrf');
    });
    await until(() => host.innerHTML === '');
    await disclose(2, 'Former viewer achievement');
    expect(host.innerHTML).toBe('');
    expect(reads).toHaveLength(3);

    await act(async () => {
      setViewer(account, token);
    });
    await until(() => reads.length === 4);
    await act(async () => {
      setViewer(account, 'test-rotated-csrf');
    });
    await until(() => host.innerHTML === '');
    await disclose(3, 'Retired credential achievement');
    expect(host.innerHTML).toBe('');
    expect(reads).toHaveLength(4);
  } finally {
    await act(async () => {
      root.unmount();
      client.clear();
      await tick();
    });
    await window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    mock.module('../src/kernel/viewer-exposure', () => exposure);
    mock.module('../src/features/engagement/progression-settings-server', () => server);
    mock.restore();
  }
});
