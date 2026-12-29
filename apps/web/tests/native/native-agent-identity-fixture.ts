import { expect } from 'bun:test';
import type { Page, Response as PlaywrightResponse } from 'playwright';
import { nativeAuthFixtureRequest, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

export type NativeAgentIdentityFixture = {
  stack: NativeWebStack;
  auth: NativeAuthStack;
  aliceId: string;
  aliceEmail: string;
  bobId: string;
  bobEmail: string;
  governorId: string;
  governorEmail: string;
  alice: Page;
  bob: Page;
  governor: Page;
  anonymous: Page;
  createAutomatedActor(operator: 'alice' | 'bob', handle: string): Promise<{ accountId: string }>;
  close(): Promise<void>;
};

function pageFor(auth: NativeAuthStack, persona: 'alice' | 'bob' | 'governor' | 'anonymous'): Promise<Page> {
  return auth.context(persona).then(async (context) => {
    const page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(20_000);
    return page;
  });
}

async function postKernel(stack: NativeWebStack, path: string, body: unknown, persona: string): Promise<Response> {
  return stack.kernel(
    path,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
      },
      body: JSON.stringify(body),
    },
    persona,
  );
}

async function requireStatus(response: Response, status: number, operation: string): Promise<unknown> {
  const body = await response.text();
  if (response.status !== status)
    throw new Error(`Native identity fixture ${operation} returned ${response.status}: ${body}`);
  return body ? JSON.parse(body) : null;
}

export async function createNativeAgentIdentityFixture(): Promise<NativeAgentIdentityFixture> {
  const nativeFixtureKey = crypto.randomUUID();
  const previousKey = process.env.NATIVE_AUTH_FIXTURE_KEY;
  let starting: Promise<NativeWebStack>;
  // startNativeWebStack snapshots the child's environment before its first
  // await. Keep this opt-in confined to the one supervisor we own.
  try {
    process.env.NATIVE_AUTH_FIXTURE_KEY = nativeFixtureKey;
    starting = startNativeWebStack();
  } finally {
    if (previousKey === undefined) delete process.env.NATIVE_AUTH_FIXTURE_KEY;
    else process.env.NATIVE_AUTH_FIXTURE_KEY = previousKey;
  }
  const stack = await starting;
  let auth: NativeAuthStack | undefined;
  try {
    auth = await startAuthStack(stack, { nativeFixtureKey, privacyContactUrl: 'mailto:privacy@example.test' });
    await auth.signIn('alice');
    await auth.signIn('bob');
    await auth.signIn('governor');
    await stack.enableAccountOperations();
    const aliceIdentity = await stack.authPersona('alice');
    const bobIdentity = await stack.authPersona('bob');
    const governorIdentity = await stack.authPersona('governor');

    const openOrganizations = await postKernel(stack, '/v1/platform/exposure/organizations:open', {}, 'governor');
    await requireStatus(openOrganizations, 200, 'open organization operations');
    const openVerification = await postKernel(stack, '/v1/platform/exposure/agent_verification:open', {}, 'governor');
    await requireStatus(openVerification, 200, 'open agent verification');

    const globalContext = '00000000-0000-8000-8000-000000000000';
    const grant = await postKernel(
      stack,
      '/v1/grants',
      {
        resource: { route: 0, id: globalContext },
        subject: { kind: 'account', id: aliceIdentity.accountId },
        actions: ['subject:create'],
        valid: '(,)',
      },
      'governor',
    );
    await requireStatus(grant, 201, 'grant Alice catalogue creation');

    const anonymous = await pageFor(auth, 'anonymous');
    return {
      stack,
      auth,
      aliceId: aliceIdentity.accountId,
      aliceEmail: aliceIdentity.email,
      bobId: bobIdentity.accountId,
      bobEmail: bobIdentity.email,
      governorId: governorIdentity.accountId,
      governorEmail: governorIdentity.email,
      alice: await pageFor(auth, 'alice'),
      bob: await pageFor(auth, 'bob'),
      governor: await pageFor(auth, 'governor'),
      anonymous,
      async createAutomatedActor(operator, handle) {
        const identity = await stack.authPersona(operator);
        const cookies = await (await auth!.context(operator)).cookies(stack.issuerOrigin);
        const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
        if (!cookie) throw new Error(`Native ${operator} has no served Auth session cookie`);
        const response = await nativeAuthFixtureRequest(
          stack,
          nativeFixtureKey,
          { command: 'automated', key: crypto.randomUUID(), operatorAccountId: identity.accountId, handle },
          { authorization: identity.authorization, cookie },
        );
        const created = (await response.json()) as { accountId?: unknown };
        if (typeof created.accountId !== 'string') throw new Error('Native automated workflow returned no account ID');
        return { accountId: created.accountId };
      },
      async close() {
        await auth!.stop();
        await stack.stop();
      },
    };
  } catch (error) {
    await auth?.stop().catch(() => {});
    await stack.stop().catch(() => {});
    throw error;
  }
}

export async function settledPage(page: Page, url: string): Promise<PlaywrightResponse | null> {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return response;
}

export const nativeProfileName = 'Alice Native';
export const nativeProfileBiography = 'A public biography edited through Settings.';

export async function createPublicCollection(stack: NativeWebStack, title: string, description?: string) {
  const response = await postKernel(stack, '/v1/collections', { title, description, visibility: 'public' }, 'alice');
  const created = (await requireStatus(response, 201, 'create a public Collection')) as {
    collection?: { id?: unknown };
  } | null;
  if (typeof created?.collection?.id !== 'string') throw new Error('Native Collection creation returned no ID');
  return created.collection.id;
}

export async function saveOwnerProfile(page: Page, web: string) {
  await settledPage(page, `${web}/en/settings#profile`);
  await page.getByLabel('Display name', { exact: true }).fill(nativeProfileName);
  await page.getByLabel('Biography', { exact: true }).fill(nativeProfileBiography);
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await page.locator('#profile').getByText('Saved', { exact: true }).waitFor();
}

type ProfileActivity = 'Posts' | 'Collections';

export async function hideOwnerActivity(
  page: Page,
  web: string,
  hidden: readonly ProfileActivity[],
  beforeSave?: () => Promise<void>,
) {
  await settledPage(page, `${web}/en/settings#public-activity`);
  const activity = page.locator('#public-activity');
  for (const name of hidden) await activity.getByRole('switch', { name, exact: true }).click();
  await activity.getByText('Unsaved activity choices', { exact: true }).waitFor();
  await beforeSave?.();
  await activity.getByRole('button', { name: 'Save activity choices', exact: true }).click();
  await activity.getByText('Saved', { exact: true }).waitFor();
}

export async function readBackOwnerProfile(page: Page, web: string, hidden: readonly ProfileActivity[]) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  const activity = page.locator('#public-activity');
  for (const name of ['Posts', 'Collections'] as const)
    expect(await activity.getByRole('switch', { name, exact: true }).getAttribute('aria-checked')).toBe(
      String(!hidden.includes(name)),
    );
  await settledPage(page, `${web}/en/settings#profile`);
  expect(await page.getByLabel('Display name', { exact: true }).inputValue()).toBe(nativeProfileName);
  expect(await page.getByLabel('Biography', { exact: true }).inputValue()).toBe(nativeProfileBiography);
}

export async function submitAccountOperation(
  page: Page,
  issuerOrigin: string,
  operation: Record<string, unknown>,
): Promise<{ approval: { status: number; body: unknown }; execution?: { status: number; body: unknown } }> {
  await page.goto(`${issuerOrigin}/security`, { waitUntil: 'domcontentloaded' });
  return page.evaluate(
    async ({ operation, operationKey }) => {
      const request = async (path: string, body: unknown) => {
        const response = await fetch(path, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
      };
      const approval = await request('/account-operations/approve', { operationKey, operation });
      if (approval.status !== 200) return { approval };
      const reference =
        approval.body && typeof approval.body === 'object' && 'reference' in approval.body
          ? approval.body.reference
          : null;
      const execution = await request('/account-operations/execute', { operationKey, operation, reference });
      return { approval, execution };
    },
    { operation, operationKey: crypto.randomUUID() },
  );
}
