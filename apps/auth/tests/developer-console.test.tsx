import { button, click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import { changedClient, type Client, type Command, type Result } from '../src/developer-apps';
import { DeveloperConsole } from '../src/developer-console';
import { developerMessages } from '../src/developer-messages';

mountedSuite();

const messages = developerMessages('en');
const client: Client = {
  app_id: 'e937168a-bb0f-4024-ba77-f64e901bd443',
  client_id: 'app-e1c3d68e-a602-44c0-a7a3-7e5b5240c613',
  platform: 'web',
  name: 'Reading companion',
  redirect_uri: 'https://reader.example.com/login',
  status: 'testing',
};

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
  const confirm = button(messages.confirm);
  await tick(() => {
    confirm.click();
    confirm.click();
  });
  await tick(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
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
      inventory: { account_id: 'owner', apps: [{ ...client, status: 'submitted' }] },
    }),
  );
  expect(text()).toContain('replacement');
  expect(text()).toContain(messages.unknown);
  expect(text()).not.toContain(client.client_id);
  expect(calls).toEqual([
    { action: 'list' },
    { action: 'submit', account_id: 'owner', client_id: client.client_id },
    { action: 'list' },
  ]);
});

test('adding a client must match the exact app and a new testing client, even when names and redirects coincide', () => {
  const redirect_uri = 'https://reader.example.com/alternate';
  const registration = {
    action: 'create' as const,
    app_id: client.app_id,
    name: client.name,
    platform: client.platform,
    redirect_uri,
  };
  const before = { account_id: 'owner', apps: [client] };
  const created = { ...client, client_id: 'app-d26277e0-d93e-4574-b510-3a2b878cd02a', redirect_uri };
  const after = (entry: Client) => ({ ...before, apps: [client, entry] });
  expect(changedClient(before, after({ ...created, app_id: 'another-app' }), registration)).toBeUndefined();
  expect(changedClient(before, after({ ...created, status: 'retired' }), registration)).toBeUndefined();
  expect(changedClient(before, after(created), registration)?.client_id).toBe(created.client_id);
});
