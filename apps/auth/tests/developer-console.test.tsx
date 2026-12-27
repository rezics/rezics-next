import { click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { expect, test } from 'bun:test';
import {
  developerOrganizationSelection,
  isDeveloperInventory,
  developerRequest,
  changedClient,
  type Client,
  type Command,
  type Result,
} from '../src/developer-apps';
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

function confirmation(label: string) {
  const action = [...host.querySelectorAll<HTMLButtonElement>('button:enabled')].find(
    (node) => node.textContent === label,
  );
  if (!action) throw new Error('Missing confirmation for ' + label);
  return action;
}
const confirmChange = (label: string) => tick(() => confirmation(label).click());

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
  await confirmChange(messages.retire);
  expect(text()).not.toContain(client.client_id);
  expect(text()).not.toContain('other-owner');
  expect(text()).toContain(messages.unknown);
  await click(m.auth_inventory_reload());
  expect(text()).toContain('replacement');
  expect(text()).toContain(messages.unknown);
  expect(text()).not.toContain(messages.checkChange);
  expect(calls).toEqual([
    { action: 'list' },
    { action: 'retire', account_id: 'owner', client_id: client.client_id },
    { action: 'list' },
  ]);
});

test('a list read locates the exact client after a lost reply without acknowledging retirement', async () => {
  const sibling = {
    ...client,
    client_id: 'app-d26277e0-d93e-4574-b510-3a2b878cd02a',
    redirect_uri: 'https://reader.example.com/alternate',
  };
  const actions: Command['action'][] = [];
  await render(
    <DeveloperConsole
      request={async ({ action }) => {
        actions.push(action);
        if (action !== 'list') return { kind: 'unavailable' };
        const apps: Client[] = actions.length === 1 ? [client, sibling] : [sibling, { ...client, status: 'retired' }];
        return { kind: 'ready', inventory: { account_id: 'owner', apps } };
      }}
    />,
  );
  await click(messages.retire);
  await confirmChange(messages.retire);
  expect(text()).not.toContain(client.name);
  await click(m.auth_inventory_reload());
  const notice = host.querySelector('[role="alert"]')!;
  expect(document.activeElement).toBe(notice);
  expect(notice.textContent).toContain(messages.compare.retire);
  expect(notice.closest('li')?.textContent).toContain(client.client_id);
  expect(notice.closest('li')?.textContent).not.toContain(sibling.client_id);
  expect(text()).not.toContain(messages.saved);
  await click(m.auth_security_target_return_dismiss());
  expect(text()).not.toContain(messages.unknown);
  expect(text()).not.toContain(messages.saved);
  const departure = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(departure);
  expect(departure.defaultPrevented).toBe(true);
  expect(actions).toEqual(['list', 'retire', 'list']);
});

test.each(['switch', 'denied', 'signedOut'] as const)(
  'the comparison cannot return after %s even when the original publisher reappears',
  async (boundary) => {
    let result: Result = first;
    await render(
      <DeveloperConsole request={async ({ action }) => (action === 'list' ? result : { kind: 'unavailable' })} />,
    );
    await click(messages.retire);
    await confirmChange(messages.retire);
    result = boundary === 'switch' ? replacement : { kind: boundary };
    await click(m.auth_inventory_reload());
    expect(text()).not.toContain(messages.checkChange);
    expect(text()).not.toContain(client.client_id);
    result = first;
    await tick(() => {
      window.dispatchEvent(new Event('pagehide'));
      const restore = new Event('pageshow');
      Object.defineProperty(restore, 'persisted', { value: true });
      window.dispatchEvent(restore);
    });
    expect(text()).toContain(client.client_id);
    expect(text()).toContain(messages.unknown);
    expect(text()).not.toContain(messages.checkChange);
  },
);

test('an unconfirmed registration never picks a new client from a matching name and callback', async () => {
  let result: Result = { kind: 'ready', inventory: { account_id: 'owner', apps: [] } };
  await render(
    <DeveloperConsole request={async ({ action }) => (action === 'list' ? result : { kind: 'unavailable' })} />,
  );
  await click(messages.newApp);
  field('name').value = client.name;
  field('redirect_uri').value = client.redirect_uri;
  await click(messages.create);
  expect(text()).not.toContain(client.name);
  expect(text()).not.toContain(client.redirect_uri);
  result = first;
  await click(m.auth_inventory_reload());
  const notice = host.querySelector('[role="alert"]')!;
  expect(notice.textContent).toContain(messages.checkRegistration);
  expect(notice.textContent).not.toContain(client.name);
  expect(notice.textContent).not.toContain(client.redirect_uri);
  expect(notice.closest('li')).toBeNull();
  expect(text()).not.toContain(messages.saved);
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
  await confirmChange(messages.submit);
  expect(calls).toEqual([{ action: 'list' }]);
  expect(field('support').getAttribute('aria-invalid')).toBe('true');
  field('support').value = publication.support;
  const confirm = confirmation(messages.submit);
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
  expect(text()).not.toContain(messages.checkChange);
  expect(text()).not.toContain(client.client_id);
  expect(calls).toEqual([
    { action: 'list' },
    { action: 'submit', account_id: 'owner', client_id: client.client_id, publication },
    { action: 'list' },
  ]);
});

test('each new registration starts with sign-in alone and sends only its own optional scopes in canonical order', async () => {
  const calls: Command[] = [];
  const firstClient: Client = { ...client, claims: ['profile', 'email', 'reading_status'] };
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
  await tick(() => field('reading_status').click());
  expect(field('reading_status').form?.textContent).toContain(messages.readingRule);
  await tick(() => field('email').click());
  await tick(() => field('profile').click());
  await click(messages.create);
  expect(text()).toContain('openid profile email reading_status');
  await click(messages.add);
  field('redirect_uri').value = secondClient.redirect_uri;
  await click(messages.register);
  const base = { action: 'create', name: client.name, platform: client.platform, account_id: 'owner' };
  expect(calls).toEqual([
    { action: 'list' },
    { ...base, redirect_uri: client.redirect_uri, claims: ['profile', 'email', 'reading_status'] },
    { ...base, app_id: client.app_id, redirect_uri: secondClient.redirect_uri, claims: [] },
  ]);
  const secondRow = [...host.querySelectorAll('li')].find((row) => row.textContent?.includes(secondClient.client_id));
  expect(secondRow?.textContent).toContain('openid');
  expect(secondRow?.textContent).not.toContain('profile');
  expect(secondRow?.textContent).not.toContain('email');
  expect(secondRow?.textContent).not.toContain('reading_status');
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
  await confirmChange(messages.submit);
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

test('matching app names keep the current target distinct from a retired namesake', async () => {
  const retired: Client = {
    ...client,
    app_id: 'e937168a-bb0f-4024-ba77-164e901bd443',
    client_id: 'app-d26277e0-d93e-4574-b510-3a2b878cd02a',
    status: 'retired',
  };
  const published: Client = { ...client, status: 'published', publication: { ...publication, listed: true } };
  await render(
    <DeveloperConsole
      request={async () => ({ kind: 'ready', inventory: { account_id: 'owner', apps: [retired, published] } })}
    />,
  );
  const headers = [...host.querySelectorAll('section header')].filter((header) => header.querySelector('h3'));
  const codes = headers.map((header) => header.querySelector('button code')?.textContent);
  expect(headers).toHaveLength(2);
  expect(codes[0]).toBeTruthy();
  expect(codes[1]).toBeTruthy();
  expect(codes[0]).not.toBe(codes[1]);
  const active = headers[1]!;
  expect(active.querySelector('h3')?.getAttribute('aria-label')).toContain(codes[1]!);
  expect(active.textContent).not.toContain(client.app_id);
  expect(active.querySelector('a')?.textContent).toContain(codes[1]!);
  expect(active.querySelector('a')?.getAttribute('href')).toBe('/apps?app_id=' + client.app_id);
  const add = [...active.querySelectorAll('button')].find((button) => button.textContent === messages.add);
  expect(add?.getAttribute('aria-label')).toContain(codes[1]!);
  await click(messages.unlist);
  const description = confirmation(messages.unlist).getAttribute('aria-describedby')!;
  const notice = document.getElementById(description);
  expect(notice?.textContent).toContain(codes[1]!);
  expect(notice?.querySelector('button code')?.textContent).toBe(client.client_id);
  expect(notice?.textContent).not.toContain(retired.client_id);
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
  expect(isDeveloperInventory({ account_id: 'owner', apps: [{ ...published, app_id: 'invalid' }] })).toBe(false);
  const detail = () => host.querySelector('a[href^="/apps?app_id="]');
  expect(detail()?.getAttribute('href')).toBe('/apps?app_id=' + client.app_id);
  await click(messages.unlist);
  expect(calls).toEqual([{ action: 'list' }]);
  expect(text()).toContain(messages.unlistNotice);
  await confirmChange(messages.unlist);
  expect(calls).toEqual([{ action: 'list' }, { action: 'unlist', client_id: client.client_id, account_id: 'owner' }]);
  expect(text()).toContain(messages.published);
  expect(text()).toContain(messages.notListed);
  expect(text()).toContain(messages.saved);
  expect(text()).not.toContain(messages.unlist);
  expect(detail()).toBeNull();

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

const organization = { organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab', handle: 'reader-studio' };
const { organization_id } = organization;
const revision = 'a'.repeat(43);

test('invalid organization links cannot load personal clients and verification returns to the exact selected publisher', async () => {
  const calls: Command[] = [];
  const query = '?organization_id=' + organization_id;
  const request = async (command: Command): Promise<Result> => {
    calls.push(command);
    return { kind: 'signedOut' };
  };
  expect(developerOrganizationSelection('')).toBeUndefined();
  for (const malformed of [
    '?organization_id=',
    '?organization_id=example',
    query + '&organization_id=' + organization_id,
    query + '&extra=1',
    '?organization_id=' + organization_id.toUpperCase(),
  ]) {
    expect(developerOrganizationSelection(malformed)).toBe('');
  }
  await render(
    <DeveloperConsole organizationId={developerOrganizationSelection('?organization_id=')} request={request} />,
  );
  expect(text()).toContain(messages.orgError);
  expect(calls).toEqual([]);
  await render(<DeveloperConsole organizationId={developerOrganizationSelection(query)} request={request} />);
  expect(calls).toEqual([{ action: 'list', organization_id }]);
  expect(host.querySelector('a[href^="/step-up?"]')?.getAttribute('href')).toBe(
    '/step-up?return_to=' + encodeURIComponent('/developers' + query),
  );
  expect(host.querySelector('a[href="/developers"]')).not.toBeNull();
});

test('a late organization list cannot appear in a personal workspace after switching back', async () => {
  const delayed = Promise.withResolvers<Result>();
  const request = async (command: Command): Promise<Result> =>
    command.organization_id ? delayed.promise : replacement;
  await render(<DeveloperConsole organizationId={organization_id} request={request} />);
  await render(<DeveloperConsole request={request} />);
  await tick(() =>
    delayed.resolve({
      kind: 'ready',
      inventory: { account_id: 'owner', organization, revision, apps: [client] },
    }),
  );
  expect(text()).toContain('replacement');
  expect(text()).not.toContain(client.client_id);
  expect(text()).not.toContain(organization.handle);
  expect(host.querySelector('a[href$="/en/accounts"]')).not.toBeNull();
});

test('organization writes use the signed-in owner and the latest reviewed revision, with no replay on conflict', async () => {
  const calls: Command[] = [];
  const next = 'b'.repeat(43);
  const before: Client = { ...client, status: 'published', publication: { ...publication, listed: true } };
  const unlisted: Client = { ...before, publication };
  let current = { account_id: 'owner', organization, revision, apps: [before] };
  await render(
    <DeveloperConsole
      organizationId={organization_id}
      request={async (command) => {
        calls.push(command);
        if (command.action === 'unlist') current = { ...current, apps: [unlisted], revision: next };
        if (command.action === 'retire') return { kind: 'conflict' };
        return { kind: 'ready', inventory: current };
      }}
    />,
  );
  expect(text()).toContain('@' + organization.handle);
  expect(host.querySelector('a[href="/data"]')).toBeNull();
  await click(messages.unlist);
  await confirmChange(messages.unlist);
  expect(text()).toContain(messages.saved);
  await click(messages.retire);
  await confirmChange(messages.retire);
  expect(text()).toContain(messages.conflict);
  expect(text()).not.toContain(client.client_id);
  await click(m.auth_inventory_reload());
  const binding = { account_id: 'owner', client_id: client.client_id, organization_id };
  expect(calls).toEqual([
    { action: 'list', organization_id },
    { action: 'unlist', ...binding, revision },
    { action: 'retire', ...binding, revision: next },
    { action: 'list', organization_id },
  ]);
  expect(text()).toContain(messages.published);
  expect(text()).not.toContain(messages.saved);
});

test('personal and organization replies cannot cross publishers or acknowledge another owner or unchanged revision', () => {
  const personal = { account_id: 'owner', apps: [client] };
  const before = { ...personal, organization, revision };
  const retired: Client = { ...client, status: 'retired' };
  const after = { ...before, revision: 'b'.repeat(43), apps: [retired] };
  const command = { action: 'retire', client_id: client.client_id } as const;
  const other = { ...organization, organization_id: client.app_id };
  expect(isDeveloperInventory(before, organization_id)).toBe(true);
  expect(isDeveloperInventory(before)).toBe(false);
  expect(isDeveloperInventory(personal, organization_id)).toBe(false);
  expect(isDeveloperInventory({ ...before, revision: 'stale' }, organization_id)).toBe(false);
  expect(isDeveloperInventory({ ...before, organization: other }, organization_id)).toBe(false);
  expect(changedClient(before, after, command)?.client_id).toBe(client.client_id);
  for (const reply of [
    { ...after, account_id: 'replacement' },
    { ...after, organization: other },
    { ...after, organization: { ...organization, handle: 'changed' } },
    { ...after, revision },
    { ...personal, apps: [retired] },
  ])
    expect(changedClient(before, reply, command)).toBeUndefined();
});
