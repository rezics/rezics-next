import { button, click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { developerRequest, changedClient, type Client, type Command, type Result } from '../src/developer-apps';
import { DeveloperConsole } from '../src/developer-console';
import { developerMessages } from '../src/developer-messages';

mountedSuite();

const messages = developerMessages('en');
const client: Client = {
  app_id: 'e937168a-bb0f-4024-ba77-f64e901bd443',
  client_id: 'app-e1c3d68e-a602-44c0-a7a3-7e5b5240c613',
  platform: 'web',
  claims: [],
  name: 'Reading companion',
  redirect_uri: 'https://reader.example.com/login',
  status: 'testing',
  publication: null,
  feedback: null,
};
const publication = {
  homepage: 'https://reader.example.com/',
  privacy: 'https://reader.example.com/privacy',
  support: 'https://reader.example.com/help',
  listed: false,
};
const field = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

const first: Result = { kind: 'ready', inventory: { account_id: 'owner', apps: [client] } };
const replacement: Result = { kind: 'ready', inventory: { account_id: 'replacement', apps: [] } };

test('a completion for a different account cannot acknowledge retirement or expose either inventory', async () => {
  const calls: Command[] = [];
  await render(
    <DeveloperConsole
      request={async (command) => {
        calls.push(command);
        if (command.action === 'retire') {
          return {
            kind: 'ready',
            inventory: { account_id: 'other-owner', apps: [{ ...client, status: 'retired' }] },
          };
        }
        return calls.length === 1 ? first : replacement;
      }}
    />,
  );
  await click(messages.retire);
  expect(calls).toEqual([{ action: 'list' }]);
  await click(messages.confirm);
  expect(text()).not.toContain(client.client_id);
  expect(text()).not.toContain('other-owner');
  expect(text()).toContain(messages.unknown);
  await click(m.auth_inventory_reload());
  expect(text()).toContain('replacement');
  expect(text()).toContain(messages.unknown);
  expect(calls).toEqual([
    { action: 'list' },
    { action: 'retire', account_id: 'owner', client_id: client.client_id },
    { action: 'list' },
  ]);
});

test('return during review submission clears client details and ignores the late confirmation without replay', async () => {
  const calls: Command[] = [];
  const pending = Promise.withResolvers<Result>();
  await render(
    <DeveloperConsole
      request={async (command) => {
        calls.push(command);
        if (command.action === 'submit') return pending.promise;
        return calls.length === 1 ? first : replacement;
      }}
    />,
  );
  await click(messages.submit);
  const homepage = field('homepage');
  homepage.value = 'https://reader.example.com';
  field('privacy').value = publication.privacy;
  field('support').value = 'https://elsewhere.example.com/help';
  await click(messages.confirm);
  expect(calls).toEqual([{ action: 'list' }]);
  expect(field('support').getAttribute('aria-invalid')).toBe('true');
  field('support').value = publication.support;
  const confirm = button(messages.confirm);
  await tick(() => {
    confirm.click();
    confirm.click();
  });
  await tick(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
  expect(homepage.value).toBe('');
  expect(host.textContent).not.toContain(client.redirect_uri);
  expect(text()).toContain(messages.unknown);
  const restore = new Event('pageshow');
  Object.defineProperty(restore, 'persisted', { value: true });
  await tick(() => {
    window.dispatchEvent(restore);
  });
  await tick(() =>
    pending.resolve({
      kind: 'ready',
      inventory: { account_id: 'owner', apps: [{ ...client, publication, status: 'submitted' }] },
    }),
  );
  expect(text()).toContain('replacement');
  expect(text()).toContain(messages.unknown);
  expect(text()).not.toContain(client.client_id);
  expect(calls).toEqual([
    { action: 'list' },
    { action: 'submit', account_id: 'owner', client_id: client.client_id, publication },
    { action: 'list' },
  ]);
});

test('each new registration starts with sign-in alone and sends only its own optional scopes in canonical order', async () => {
  const calls: Command[] = [];
  const firstClient: Client = { ...client, claims: ['profile', 'email'] };
  const secondClient: Client = {
    ...client,
    client_id: 'app-d26277e0-d93e-4574-b510-3a2b878cd02a',
    redirect_uri: 'https://reader.example.com/alternate',
  };
  await render(
    <DeveloperConsole
      request={async (command) => {
        calls.push(command);
        const apps = command.action === 'create' ? (command.app_id ? [firstClient, secondClient] : [firstClient]) : [];
        return { kind: 'ready', inventory: { account_id: 'owner', apps } };
      }}
    />,
  );
  await click(messages.newApp);
  field('name').value = client.name;
  field('redirect_uri').value = client.redirect_uri;
  await tick(() => field('email').click());
  await tick(() => field('profile').click());
  await click(messages.create);
  expect(text()).toContain('openid profile email');
  await click(messages.add);
  field('redirect_uri').value = secondClient.redirect_uri;
  await click(messages.register);
  const base = { action: 'create', name: client.name, platform: client.platform, account_id: 'owner' };
  expect(calls).toEqual([
    { action: 'list' },
    { ...base, redirect_uri: client.redirect_uri, claims: ['profile', 'email'] },
    { ...base, app_id: client.app_id, redirect_uri: secondClient.redirect_uri, claims: [] },
  ]);
  const secondRow = [...host.querySelectorAll('li')].find((row) => row.textContent?.includes(secondClient.client_id));
  expect(secondRow?.textContent).toContain('openid');
  expect(secondRow?.textContent).not.toContain('profile');
  expect(secondRow?.textContent).not.toContain('email');
});

test('adding a client must match the exact app and a new testing client, even when names and redirects coincide', () => {
  const redirect_uri = 'https://reader.example.com/alternate';
  const registration = {
    action: 'create' as const,
    app_id: client.app_id,
    name: client.name,
    platform: client.platform,
    claims: client.claims,
    redirect_uri,
  };
  const before = { account_id: 'owner', apps: [client] };
  const created = { ...client, client_id: 'app-d26277e0-d93e-4574-b510-3a2b878cd02a', redirect_uri };
  const after = (entry: Client) => ({ ...before, apps: [client, entry] });
  expect(changedClient(before, after({ ...created, app_id: 'another-app' }), registration)).toBeUndefined();
  expect(changedClient(before, after({ ...created, status: 'retired' }), registration)).toBeUndefined();
  expect(changedClient(before, after({ ...created, claims: ['email'] }), registration)).toBeUndefined();
  expect(changedClient(before, after(created), registration)?.client_id).toBe(created.client_id);
});

test('a rejected client can correct public links and request a listing, and suspension cannot be resubmitted', async () => {
  const rejected: Client = { ...client, publication, feedback: 'privacy' };
  const suspended: Client = {
    ...client,
    publication,
    feedback: 'policy',
    client_id: 'app-05c9a585-681a-4b5a-a926-c93237c570f0',
    status: 'retired',
    redirect_uri: 'https://reader.example.com/old',
  };
  const corrected = { ...publication, privacy: 'https://reader.example.com/policy', listed: true };
  const calls: Command[] = [];
  await render(
    <DeveloperConsole
      request={async (command) => {
        calls.push(command);
        const row: Client =
          command.action === 'submit' ? { ...client, status: 'submitted', publication: corrected } : rejected;
        return { kind: 'ready', inventory: { account_id: 'owner', apps: [row, suspended] } };
      }}
    />,
  );
  expect(text()).toContain(messages.feedback.privacy);
  const suspendedRow = [...host.querySelectorAll('li')].find((row) => row.textContent?.includes(suspended.client_id));
  expect(suspendedRow?.textContent).toContain(messages.suspended);
  expect(suspendedRow!.textContent).not.toContain(messages.resubmit);
  await click(messages.resubmit);
  expect(field('privacy').value).toBe(publication.privacy);
  field('privacy').value = corrected.privacy;
  await tick(() => host.querySelector<HTMLElement>('[role="checkbox"]')!.click());
  await click(messages.confirm);
  expect(calls).toEqual([
    { action: 'list' },
    { action: 'submit', client_id: client.client_id, account_id: 'owner', publication: corrected },
  ]);
  expect(text()).toContain(messages.requested);
  expect(text()).not.toContain(messages.feedback.privacy);
  expect(host.querySelector(`a[href="${corrected.privacy}"]`)).not.toBeNull();

  const before = { account_id: 'owner', apps: [rejected] };
  const submission = { action: 'submit', client_id: client.client_id, publication: corrected } as const;
  const stale: Client = { ...client, publication, status: 'submitted' };
  expect(changedClient(before, { ...before, apps: [stale] }, submission)).toBeUndefined();
  const expanded: Client = { ...stale, publication: corrected, claims: ['profile'] };
  expect(changedClient(before, { ...before, apps: [expanded] }, submission)).toBeUndefined();
});

test('withdrawing a directory entry confirms only the original published client with listing disabled', async () => {
  const published: Client = { ...client, status: 'published', publication: { ...publication, listed: true } };
  const calls: Command[] = [];
  await render(
    <DeveloperConsole
      request={async (command) => {
        calls.push(command);
        const row = command.action === 'unlist' ? { ...published, publication } : published;
        return { kind: 'ready', inventory: { account_id: 'owner', apps: [row] } };
      }}
    />,
  );
  await click(messages.unlist);
  expect(calls).toEqual([{ action: 'list' }]);
  expect(text()).toContain(messages.unlistNotice);
  await click(messages.confirm);
  expect(calls).toEqual([{ action: 'list' }, { action: 'unlist', client_id: client.client_id, account_id: 'owner' }]);
  expect(text()).toContain(messages.published);
  expect(text()).toContain(messages.notListed);
  expect(text()).toContain(messages.saved);
  expect(text()).not.toContain(messages.unlist);

  const before = { account_id: 'owner', apps: [published] };
  const change = { action: 'unlist', client_id: client.client_id } as const;
  expect(changedClient(before, before, change)).toBeUndefined();
  expect(
    changedClient(before, { ...before, apps: [{ ...published, publication, status: 'retired' }] }, change),
  ).toBeUndefined();
  expect(
    changedClient(
      before,
      { ...before, apps: [{ ...published, publication: { ...publication, privacy: publication.support } }] },
      change,
    ),
  ).toBeUndefined();
});

test('the console rejects a client with an off-origin link before showing any private publication details', async () => {
  const original = globalThis.fetch;
  let support = publication.support;
  globalThis.fetch = (async () =>
    Response.json({
      account_id: 'owner',
      apps: [{ ...client, status: 'published', publication: { ...publication, support } }],
    })) as typeof fetch;
  const list = () => developerRequest({ action: 'list' }, new AbortController().signal);
  try {
    expect((await list()).kind).toBe('ready');
    support = 'https://elsewhere.example.com/help';
    expect((await list()).kind).toBe('unavailable');
  } finally {
    globalThis.fetch = original;
  }
});
