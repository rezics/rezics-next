import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';
import type { QueueTransport } from '../src/features/import-review/provider-queue';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { ProviderQueueJourney } = await import('../src/features/import-review/provider-queue-journey');
const { peekProviderQueueReturn, saveProviderQueueReturn } =
  await import('../src/features/import-review/provider-queue');
const { providerSessionSource } = await import('../src/features/import-review/provider-visit');
const { providerQueueFixture } = await import('../src/kernel/fake/provider-review-queue');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { sessionQuery } = await import('../src/session/query');

afterAll(async () => {
  await dom.restore();
  mock.restore();
});

test('returning from a candidate restores the admitted queue and rereads its exact cursor once', async () => {
  setLocale('en', { reload: false });
  const fixture = providerQueueFixture('empty');
  const read = mock<QueueTransport['read']>(fixture.transport.read);
  const adapters = () => ({ contexts: fixture.contexts, transport: { ...fixture.transport, read } });
  const client = new QueryClient();
  const account = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10';
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: account, csrfToken: 'provider-csrf' });
  const source = providerSessionSource(client);
  const admission = source.snapshot()!;
  const cursor = 'opaque+/second-page==';
  const saved = saveProviderQueueReturn(source, admission, {
    scope: { source: 'wikidata', context: fixture.editorial.id, status: 'accepted_unselected' },
    contextLabel: 'Book editors',
    history: { addresses: [undefined, cursor], index: 1, truncated: false },
    candidate: { subject: account, property: 'schema:inLanguage', candidate: fixture.suggestions[0]!.id },
  });
  expect(saved).toBeDefined();

  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const render = (key: string) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <ProviderQueueJourney adapters={adapters} key={key} />
        </QueryClientProvider>,
      );
    });
  try {
    await render('return');
    expect(host.querySelector<HTMLInputElement>('input[list]')?.value).toBe('wikidata');
    expect(host.textContent).toContain(m.provider_scope_selected({ label: 'Book editors' }));
    expect(host.textContent).toContain(m.prq_return_moved());
    expect(read.mock.calls).toEqual([[saved!.scope, cursor, undefined]]);
    expect(peekProviderQueueReturn(source, admission)).toBeUndefined();

    await render('fresh');
    expect(host.querySelector<HTMLInputElement>('input[list]')?.value).toBe('');
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});
