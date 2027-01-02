import { expect } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { startAuthStack } from './auth-stack.ts';
import { currentNativeLifecycle, nativeTest } from './lifecycle.ts';
import { startNativeAuthIssuerProxy } from './native-auth-security-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';
import { requestNativeCommunity, waitForRealmMembership } from './native-realms-spaces-fixture.ts';

// The grant, account labels and discussion are fixtures. Only the Website writes memberships.
async function fixture(
  stack: NativeWebStack,
  persona: string,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
) {
  const { status, data } = await requestNativeCommunity(stack, persona, method, path, body);
  if (status < 200 || status >= 300) throw new Error(`${method} ${path} returned ${status}`);
  return data;
}

async function namesake(stack: NativeWebStack, persona: string) {
  const { accountId } = await stack.authPersona(persona);
  await fixture(stack, persona, '/v1/accounts/' + accountId, { displayName: 'Alex Chen' }, 'PATCH');
  const { accounts } = await fixture(stack, persona, '/v1/accounts?ids=' + accountId);
  const account = (accounts as { id: string; handle: string | null }[]).find((row) => row.id === accountId);
  if (!account?.handle) throw new Error('The reading fixture requires a public handle');
  return { accountId, handle: account.handle };
}

async function open(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}

async function activate(locator: Locator) {
  await locator.focus();
  await locator.press('Enter');
}

// The native scheduler can publish after the visible check budget has elapsed.
async function afterPublication(ready: Locator, retry: Locator) {
  await ready.or(retry).first().waitFor({ timeout: 30_000 });
  if (!(await ready.isVisible())) await activate(retry);
  await ready.waitFor();
}

async function concealed(stack: NativeWebStack, reader: Page, url: string, path: string, hiddenText: string) {
  await stack.syncKernelRequests();
  const start = stack.kernelRequests().length;
  await open(reader, url);
  const personalMiss = () =>
    stack
      .kernelRequests()
      .slice(start)
      .filter(
        (request) =>
          !request.fixtureRequest &&
          request.authorization !== null &&
          new URL(request.url, stack.kernelOrigin).pathname === path &&
          request.method === 'GET' &&
          request.responseStatus === 404,
      );
  // A server miss alone does not prove what the signed-in browser can see.
  const deadline = Date.now() + 30_000;
  do {
    await stack.syncKernelRequests();
    if (personalMiss().length) break;
    await Bun.sleep(100);
  } while (Date.now() < deadline);
  await reader.getByRole('heading', { name: 'Page not found', exact: true }).waitFor();
  await stack.syncKernelRequests();
  expect(personalMiss().length).toBe(1);
  expect(await reader.locator('main').innerText()).not.toContain(hiddenText);
}

nativeTest(
  'Private Realm access follows direct membership, a named invitation and an approved request across ordinary links',
  1_800_000,
  async () => {
    const lifecycle = currentNativeLifecycle()!;
    const issuer = await startNativeAuthIssuerProxy();
    lifecycle.register({ label: 'Realm sign-in issuer', close: () => issuer.stop(), force: () => issuer.stop() });
    const stack = await startNativeWebStack({ issuerOrigin: issuer.origin, webTls: issuer.webTls });
    issuer.setUpstream(stack.authIssuer);
    const { accountId } = await stack.authPersona('alice');
    await fixture(stack, 'governor', '/v1/grants', {
      resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
      subject: { kind: 'account', id: accountId },
      actions: ['realm:create'],
      valid: '(,)',
    });
    const target = await namesake(stack, 'bob');
    const other = await namesake(stack, 'outsider');
    const auth = await startAuthStack(stack);
    const creator = (await auth.signIn('alice', { returnTo: '/en/realms' })).continueOnPage();
    await open(creator, stack.web + '/en/realms/new');
    const button = (name: string) => creator.getByRole('button', { name, exact: true });
    const title = 'Island reading circle';
    await creator.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
    await creator
      .getByRole('textbox', { name: 'Summary', exact: true })
      .fill('Coastal stories and their translations.');
    await creator.getByRole('combobox', { name: 'Realm access', exact: true }).click();
    await creator.getByRole('option', { name: 'Hidden · Invitation only', exact: true }).click();
    await activate(button('Create Realm'));
    const home = await creator.getByRole('link', { name: title, exact: true }).getAttribute('href');
    if (!home) throw new Error('Missing created Realm link');
    const id = home.split('/').at(-1)!;
    const realm = '/v1/realms/' + id;
    const roster = realm + '/members';
    const homeUrl = new URL(home, stack.web).href;
    expect((await fixture(stack, 'alice', realm)).realm).toMatchObject({ visibility: 'protected', contextId: null });
    expect((await fixture(stack, 'alice', roster + '/me')).state).toBe('none');
    await activate(creator.getByRole('link', { name: 'Add member', exact: true }));
    const lookup = creator.getByLabel('Handle, profile link or account ID', { exact: true });
    await lookup.waitFor();
    await lookup.fill(accountId);
    await lookup.press('Enter');
    await creator
      .getByText(/You’re not a member/)
      .first()
      .waitFor();
    expect(await button('Add member').count()).toBe(0);
    await creator.keyboard.press('Escape');
    await lookup.waitFor();
    const body = 'Compare one harbour passage in two translations.';
    const discussion = 'How do you translate a place name?';
    const { thread } = await fixture(stack, 'alice', '/v1/threads', {
      placeId: id,
      kind: 'discussion',
      title: discussion,
      body: fromPlainText(body),
      licence: 'MIT',
      visibility: 'published',
    });
    const context = await auth.newContext('bob', { viewport: { width: 390, height: 844 }, hasTouch: true });
    const reader = (await auth.signIn('bob', { context, returnTo: '/en/realms' })).continueOnPage();
    await concealed(stack, reader, homeUrl, realm, title);
    const review = async (handle: string) => {
      await lookup.fill(stack.web + '/en/@' + handle);
      await lookup.press('Enter');
      await creator.getByText('Alex Chen', { exact: true }).first().waitFor();
      await creator
        .getByText('@' + handle, { exact: true })
        .first()
        .waitFor();
      await activate(button('Add member'));
      await button('Confirm addition').waitFor();
    };
    await review(other.handle);
    await creator.keyboard.press('Escape');
    await button('Add member').waitFor();
    await creator.keyboard.press('Escape');
    await lookup.waitFor();
    expect(await lookup.evaluate((el) => el === document.activeElement)).toBe(true);
    await stack.syncKernelRequests();
    const additions = () =>
      stack.kernelRequests().filter((q) => !q.fixtureRequest && q.url === roster && q.method === 'POST');
    expect(additions().length).toBe(0);
    await review(target.handle);
    await activate(button('Confirm addition'));
    await waitForRealmMembership(stack, id, 'bob', 'member');
    const check = button('Check member status');
    await afterPublication(button('Remove member'), check);
    await stack.syncKernelRequests();
    expect(additions().map((q) => q.responseStatus)).toEqual([202]);
    const { selected } = await fixture(stack, 'alice', roster + '?accountId=' + other.accountId);
    expect(selected).toMatchObject({ accountId: other.accountId, membership: 'none' });
    expect((await requestNativeCommunity(stack, 'outsider', 'GET', realm)).status).toBe(404);
    await open(reader, homeUrl);
    await reader.getByRole('link', { name: discussion, exact: true }).first().tap();
    const threadId = (thread as { id: string }).id;
    await reader.waitForURL((u) => u.pathname.startsWith('/en/threads/' + threadId + '/'));
    await reader.getByText(body, { exact: true }).first().waitFor();
    const threadUrl = reader.url();
    await reader.getByRole('button', { name: 'You', exact: true }).tap();
    await reader.getByRole('link', { name: 'Your Realms', exact: true }).tap();
    const entry = reader
      .getByRole('article', { name: title, exact: true })
      .getByRole('link', { name: title, exact: true });
    expect(await entry.getAttribute('href')).toBe(home);
    await entry.tap();
    await reader.getByRole('link', { name: discussion, exact: true }).first().waitFor();
    await activate(button('Remove member'));
    await creator.getByText(/End this membership/).waitFor();
    await activate(button('Remove member'));
    await waitForRealmMembership(stack, id, 'bob', 'none');
    await afterPublication(creator.getByText('The reviewed membership has ended.'), check);
    await concealed(stack, reader, homeUrl, realm, title);
    await concealed(stack, reader, threadUrl, '/v1/threads/' + threadId + '/reading-page', body);
    const inventory = await fixture(stack, 'bob', '/v1/me/realms');
    expect((inventory.items as { realmId: string }[]).map((item) => item.realmId)).not.toContain(id);

    // The same ordinary UUID opens a hidden invitation only for its intended recipient.
    await open(creator, homeUrl + '/members');
    await lookup.fill('@' + target.handle);
    await lookup.press('Enter');
    await activate(button('Invite to join'));
    await activate(button('Confirm invitation'));
    await button('Copy link').waitFor();
    expect((await requestNativeCommunity(stack, 'outsider', 'GET', realm + '/admissions/me')).status).toBe(404);
    await open(reader, homeUrl);
    const accept = reader.getByRole('button', { name: 'Accept invitation', exact: true });
    await accept.waitFor();
    expect(await reader.locator('main').innerText()).not.toContain(discussion);
    await accept.tap();
    await waitForRealmMembership(stack, id, 'bob', 'member');
    await afterPublication(
      reader.getByRole('link', { name: discussion, exact: true }).first(),
      reader.getByRole('button', { name: 'Check membership', exact: true }),
    );

    // Opening an introduction never copies earlier discussions or the internal summary.
    const introduction = 'Readers comparing island literature are welcome.';
    await open(creator, stack.web + '/en/realms/new?realmId=' + id);
    await creator.getByRole('combobox', { name: 'Realm access', exact: true }).click();
    await creator.getByRole('option', { name: 'Private · Approval required', exact: true }).click();
    const description = creator.getByRole('textbox', { name: 'Public introduction (optional)' });
    expect(await description.inputValue()).toBe('');
    await description.fill(introduction);
    const save = button('Save Realm settings');
    expect(await save.isDisabled()).toBe(true);
    await creator.getByRole('checkbox', { name: /share the title, address and introduction/ }).check();
    await activate(save);
    await creator.getByText('Your changes are saved.', { exact: true }).waitFor();
    const applicant = (await auth.signIn('outsider', { returnTo: '/en/realms' })).continueOnPage();
    await open(applicant, homeUrl);
    await applicant.getByText(introduction, { exact: true }).waitFor();
    const guestPage = await applicant.locator('main').innerText();
    expect(guestPage).not.toContain(discussion);
    expect(guestPage).not.toContain('Coastal stories and their translations.');
    const message = 'I read the French edition.';
    await applicant.getByRole('textbox', { name: 'Message to managers (optional)' }).fill(message);
    await activate(applicant.getByRole('button', { name: 'Request to join', exact: true }));
    await applicant.getByRole('button', { name: 'Withdraw request' }).waitFor();
    expect((await requestNativeCommunity(stack, 'outsider', 'GET', realm)).status).toBe(404);
    await open(creator, homeUrl + '/members');
    await creator.getByText('Requests and invitations', { exact: true }).click();
    await creator.getByText(message, { exact: true }).waitFor();
    await activate(button('Approve'));
    const decision = creator.getByRole('group', { name: 'Approve', exact: true });
    expect(await decision.innerText()).toContain('@' + other.handle);
    await activate(decision.getByRole('button', { name: 'Confirm', exact: true }));
    await creator.getByText(/Request approved/).waitFor();
    await waitForRealmMembership(stack, id, 'outsider', 'member');
    await activate(applicant.getByRole('button', { name: 'Check membership', exact: true }));
    await applicant.getByRole('link', { name: discussion, exact: true }).first().waitFor();
  },
);
