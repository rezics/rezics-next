import { expect } from 'bun:test';
import { prepareNativeAuthMessages, startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { startNativeWebStack } from './stack.ts';

const globalContext = { route: 0, id: '00000000-0000-8000-8000-000000000000' };

const duties = [
  {
    persona: 'alice',
    actions: ['context:accept'],
    title: 'Import review queue',
    path: '/en/imports/review',
  },
  {
    persona: 'bob',
    actions: ['account:verify_agent', 'gate:agent_verification'],
    title: 'Review account verifications',
    path: '/en/review/account-verifications',
    ready: 'There are no pending requests on this page.',
  },
  {
    persona: 'editor',
    actions: ['definitions:publish', 'gate:definition_publication'],
    title: 'Publish a catalogue',
    path: '/en/catalogue/definitions/publish',
    input: 'Catalogue file',
  },
  {
    persona: 'outsider',
    actions: ['exposure:manage_read'],
    title: 'Public availability',
    path: '/en/platform/exposure',
    ready: 'These actions are unavailable. You need a current permission to open or close before you can change this.',
  },
] as const;

nativeTest('each platform duty leads from Staff tools to its own native workflow', 600_000, async () => {
  await prepareNativeAuthMessages();
  const stack = await startNativeWebStack();
  const auth = await startAuthStack(stack);

  for (const duty of duties) {
    const { accountId } = await stack.authPersona(duty.persona);
    const granted = await stack.kernel(
      '/v1/grants',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify({
          resource: globalContext,
          subject: { kind: 'account', id: accountId },
          actions: duty.actions,
          valid: '(,)',
        }),
      },
      'governor',
    );
    if (granted.status !== 201)
      throw new Error(`Could not grant ${duty.title}: ${granted.status} ${await granted.text()}`);

    const context = await auth.newContext(duty.persona);
    try {
      const page = (await auth.signIn(duty.persona, { context, sessionOnly: true })).continueOnPage();
      page.setDefaultTimeout(45_000);
      const response = await page.goto(`${stack.web}/en/platform/staff`, { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBe(200);
      const tools = page.getByRole('region', { name: 'Staff tools', exact: true });
      const link = tools.getByRole('link', { name: duty.title, exact: true });
      await link.waitFor({ state: 'visible' });
      expect(await tools.getByRole('link').allTextContents()).toEqual(
        duty.persona === 'bob' ? [duty.title, 'User accounts'] : [duty.title],
      );
      await link.click();
      await page.waitForURL((url) => url.pathname === duty.path);
      await page.getByRole('heading', { name: duty.title, exact: true }).waitFor({ state: 'visible' });
      if ('ready' in duty) await page.getByText(duty.ready, { exact: true }).waitFor({ state: 'visible' });
      if ('input' in duty) await page.getByLabel(duty.input, { exact: true }).waitFor({ state: 'visible' });
    } finally {
      await context.close();
    }
  }
});
