// Run inside dev-stack.ts walk. The host provisions the developer and owns native services.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { createKernelClient, type KernelClient, type QuestionManagementPage } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { chromium, type Browser, type Page } from 'playwright';
import { walkStackAdmitted } from '../../../scripts/stack-run.ts';
import { startSeededWalkFrontends, walkStackPorts } from '../../../scripts/walk-stack.ts';
import { walkWebsiteIdentity } from './walk-website.ts';
import { registerWalkReader, signInWalkReader } from './walk-website-browser.ts';

const root = resolve(import.meta.dir, '../../..');
const env = process.env;
if (!walkStackAdmitted(env, root)) throw new Error('Question management requires an admitted walk stack');

const ports = walkStackPorts(Number(env.REZICS_WALK_STACK_SLOT));
function origin(service: 'web' | 'issuer' | 'kernel' | 'native') {
  const address = `http://127.0.0.1:${ports[service]}`;
  if (env[`REZICS_LOCAL_STACK_${service.toUpperCase()}_ORIGIN`] !== address)
    throw new Error('Question management needs the assigned walk origins');
  return address;
}
const stack = { web: origin('web'), issuer: origin('issuer'), kernel: origin('kernel'), native: origin('native') };
const outDir = resolve(root, '.temp/walk-run/question-management');
const shots = resolve(outDir, 'screens');
mkdirSync(shots, { recursive: true, mode: 0o700 });

const stamp = Date.now().toString(36);
const label = `Walk clarity ${stamp}`;
const caption = `Walk caption ${stamp}`;
const meaning = 'Judge the clarity of the walk fixture independently of enjoyment.';
const privateLabel = `Private clarity ${stamp}`;
type Result = {
  step: string;
  ok: boolean;
  detail?: string | { realmId: string; questionId: string | null; steps: number };
};
const results: Result[] = [];

function record(result: Result) {
  results.push(result);
  console.log(result.ok ? 'PASS' : 'FAIL', result.step, result.detail ?? '');
  if (!result.ok) process.exitCode = 1;
  writeFileSync(resolve(outDir, 'results.json'), JSON.stringify(results, null, 2), { mode: 0o600 });
}

function stage(name: string) {
  console.log(new Date().toISOString(), 'STAGE', name);
}

class WalkFailure extends Error {}
function check(value: unknown, detail: string): asserts value {
  if (!value) throw new WalkFailure(detail);
}

// Never copy raw errors, HTTP bodies or authorization URLs into the log or receipt.
async function step<T>(name: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    const value = await run();
    record({ step: name, ok: true });
    return value;
  } catch (error) {
    const detail = error instanceof WalkFailure ? error.message : 'Could not complete this step';
    record({ step: name, ok: false, detail });
  }
}

function accepted<T>(reply: { status: number; data: T }, status = 200): NonNullable<T> {
  check(reply.status === status && reply.data != null, `Expected HTTP ${status}, received ${reply.status}`);
  return reply.data;
}

function refused(reply: { status: number; error: { value: unknown } | null }, status: number, code: string) {
  const problem = reply.error?.value;
  check(
    reply.status === status && problem && typeof problem === 'object' && 'code' in problem && problem.code === code,
    `Expected HTTP ${status} ${code}, received HTTP ${reply.status}`,
  );
}

const command = () => ({ headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } });
type Account = { email: string; password: string };
type Reader = { accountId: string; client: KernelClient };

async function identity(account: Account): Promise<Reader> {
  const { accountId, bearer } = await walkWebsiteIdentity(stack, account);
  return { accountId, client: createKernelClient(stack.kernel, { headers: { authorization: `Bearer ${bearer}` } }) };
}

function management(client: KernelClient, realmId: string, selectedQuestionId?: string) {
  return client
    .realms({ realmId })
    ['rating-questions'].management.get({ query: selectedQuestionId ? { selectedQuestionId } : {} });
}

async function inspect(reader: Reader, realmId: string, questionId: string) {
  const page: QuestionManagementPage = accepted(await management(reader.client, realmId, questionId));
  check(
    page.viewer.accountId === reader.accountId &&
      page.realmId === realmId &&
      page.selected?.question.id === questionId &&
      page.selected.question.realmId === realmId,
    'Unexpected viewer, Realm or selected definition',
  );
  const { question, actions } = page.selected;
  const target = `/v1/rating-questions/${questionId}`;
  check(page.selected.readback === target && page.selected.history === `${target}/labels`, 'Wrong inspection links');
  if (actions.lifecycle) {
    const action = question.lifecycle.state === 'active' ? 'retire' : 'restore';
    check(
      actions.lifecycle.method === 'POST' &&
        actions.lifecycle.href === `${target}:${action}` &&
        actions.lifecycle.expectedLifecycleRevision === question.lifecycle.revision,
      'Lifecycle command does not match the inspected question',
    );
  }
  const active = page.directory.ratingQuestions.find((item) => item.id === questionId);
  check(
    isDeepStrictEqual(active, question.lifecycle.state === 'active' ? question : undefined),
    'The directory and selected definition disagree',
  );
  return { question, actions, create: page.actions.create };
}

async function createRealm(manager: Reader, visibility: 'public' | 'protected') {
  const { realm } = accepted(
    await manager.client.realms.post(
      { title: `Walk ${visibility} Realm ${stamp}`, visibility, contextId: PAGE_GLOBAL_CONTEXT },
      command(),
    ),
    201,
  );
  check(realm.realmId && realm.visibility === visibility, 'Unexpected Realm creation receipt');
  return realm.realmId;
}

const path = (realmId: string, questionId?: string) =>
  `/en/realms/${realmId}/questions${questionId ? `?selectedQuestionId=${questionId}` : ''}`;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const shot = (page: Page, name: string) => page.screenshot({ path: resolve(shots, `${name}.png`), fullPage: true });

async function visit(page: Page, destination: string) {
  const response = await page.goto(stack.web + destination, { waitUntil: 'domcontentloaded' });
  check(response?.status() === 200 && page.url() === stack.web + destination, 'Expected the signed-in question page');
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function noEditing(page: Page) {
  for (const name of ['Create definition', 'Change caption', 'Retire question', 'Restore question'])
    check((await button(page, name).count()) === 0, 'Management action visible to a reader');
}

async function newPage(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultNavigationTimeout(120_000);
  page.setDefaultTimeout(60_000);
  return page;
}

async function register(browser: Browser, role: 'member' | 'other', destination: string, existing: Set<string>) {
  const handle = `${role}_${stamp}`;
  const account = { handle, email: `${handle}@example.test`, password: crypto.randomUUID() };
  const accountId = await step(`${role}: ordinary sign-up through the Auth pages`, async () => {
    const page = await newPage(browser);
    try {
      const id = await registerWalkReader(page, stack, account);
      check(id && !existing.has(id), 'Expected a distinct new account');
      existing.add(id);
      return id;
    } finally {
      await page.close();
    }
  });
  if (!accountId) return;
  const reader = await step(`${role}: independent Website grant matches registration`, async () => {
    const reader = await identity(account);
    check(reader.accountId === accountId, 'Website and registration accounts differ');
    return reader;
  });
  const page = await step(`${role}: sign in through the Auth pages`, async () => {
    const page = await newPage(browser);
    await signInWalkReader(page, stack, account, destination);
    check(page.url() === stack.web + destination, 'Wrong question destination after sign-in');
    return page;
  });
  return { reader, page };
}

async function manage(page: Page, manager: Reader, realmId: string) {
  await step('manager: create definition through the mounted page', async () => {
    await button(page, 'Create definition').click();
    const form = page.getByRole('region', { name: 'Create definition', exact: true });
    await form.getByLabel('Fixed meaning', { exact: true }).fill(meaning);
    await form.getByLabel('Rating question', { exact: true }).fill(label);
    await button(page, 'Review definition').click();
    await button(page, 'Confirm creation').click();
    await page.getByRole('heading', { name: label, exact: true }).waitFor();
    await shot(page, 'manager-01-created');
  });

  const question = await step('manager: independent readback of the created question', async () => {
    const id = new URL(page.url()).searchParams.get('selectedQuestionId');
    check(id, 'Creation did not select a definition');
    const { question, create } = await inspect(manager, realmId, id);
    check(
      create && question.label === label && question.meaning === meaning && question.canonicalLabel === label,
      'Unexpected question definition',
    );
    check(
      question.revision === 1 &&
        question.labelRevision === 1 &&
        question.lifecycle.revision === 1 &&
        question.lifecycle.state === 'active',
      'Unexpected initial revisions',
    );
    return question;
  });
  if (!question) return;
  const questionId = question.id;
  const target = manager.client['rating-questions']({ questionId });
  await step('manager: caption revision through the native command', async () => {
    const result = accepted(
      await target.label.put({ expectedLabelRevision: question.labelRevision, label: caption }, command()),
    );
    check(
      result.questionId === questionId && result.labelRevision === 2 && result.label === caption,
      'Wrong caption receipt',
    );
  });
  await step('manager: caption history lists both revisions', async () => {
    const history = accepted(await target.labels.get({ query: { limit: 20 } }));
    const expected = [label, caption];
    check(
      history.next === null &&
        history.labels.length === expected.length &&
        history.labels.every(
          (item, i) => item.questionId === questionId && item.labelRevision === i + 1 && item.label === expected[i],
        ),
      'Caption history does not retain both revisions',
    );
  });
  await step('manager: current readback shows the new caption', async () => {
    const { question: current, actions } = await inspect(manager, realmId, questionId);
    check(
      isDeepStrictEqual(current, { ...question, label: caption, labelRevision: 2 }) &&
        actions.caption?.expectedLabelRevision === 2 &&
        actions.lifecycle,
      'Caption changed the definition or lifecycle',
    );
  });

  async function transition(action: '$retire' | '$restore', expectedLifecycleRevision: number) {
    const result = accepted(await target[action].post({ expectedLifecycleRevision }, command()));
    const state = action === '$retire' ? 'retired' : 'active';
    check(
      result.questionId === questionId &&
        result.lifecycle.state === state &&
        result.lifecycle.revision === expectedLifecycleRevision + 1,
      'Wrong lifecycle receipt',
    );
    return result.lifecycle;
  }
  const retired = await step('manager: retire through the native command', () =>
    transition('$retire', question.lifecycle.revision),
  );
  if (retired) {
    await step('manager: retired question stays inspectable outside the directory', async () => {
      const { question, actions } = await inspect(manager, realmId, questionId);
      check(isDeepStrictEqual(question.lifecycle, retired) && actions.lifecycle, 'Missing exact restore advice');
    });
    await step('manager: restore through the native command', () => transition('$restore', retired.revision));
  }
  return questionId;
}

async function walk(browser: Browser) {
  stage('persona');
  const account = await step('persona: stack developer provisioned', async () => {
    const { password } = JSON.parse(readFileSync(resolve(root, '.temp/local-stack/keys.json'), 'utf8')) as {
      password: string;
    };
    check(typeof password === 'string' && password, 'Missing stack developer password');
    return { email: 'developer@rezics.test', password };
  });
  if (!account) return;
  stage('manager');
  const manager = await step('manager: independent Website grant', () => identity(account));
  if (!manager) return;
  const realmId = await step('manager: create public Realm', () => createRealm(manager, 'public'));
  if (!realmId) return;
  const managerPage = await newPage(browser);
  await step('manager: sign in through the mounted Auth pages', () =>
    signInWalkReader(managerPage, stack, account, path(realmId)),
  );
  const questionId = await manage(managerPage, manager, realmId);
  const destination = path(realmId, questionId);

  // A public Realm admits readers without management powers. Concealment needs a protected definition.
  const hidden = await step('manager: publish a protected definition', async () => {
    const id = await createRealm(manager, 'protected');
    const question = accepted(
      await manager.client.realms({ realmId: id })['rating-questions'].post(
        { label: privateLabel, meaning, grain: 'release', scale: { min: 0, max: 20, displayStep: 1 } },
        command(),
      ),
      201,
    );
    check(question.id && question.realmId === id && question.label === privateLabel, 'Wrong protected definition');
    return { realmId: id, questionId: question.id };
  });

  stage('anonymous');
  await step('anonymous: management read requires authentication', async () => {
    refused(await management(createKernelClient(stack.kernel), realmId), 401, 'authentication_required');
  });
  await step('anonymous: mounted page requires sign-in and keeps the return destination', async () => {
    const page = await newPage(browser);
    try {
      const [redirect] = await Promise.all([
        page.waitForRequest((request) => {
          const url = new URL(request.url());
          return url.origin === stack.web && url.pathname === '/auth/sign-in';
        }),
        page.goto(stack.web + destination, { waitUntil: 'domcontentloaded' }),
      ]);
      check(new URL(redirect.url()).searchParams.get('return_to') === destination, 'Incorrect sign-in return');
      await button(page, 'Sign in').waitFor();
      check(new URL(page.url()).origin === stack.issuer, 'Expected the Auth sign-in page');
      await noEditing(page);
      for (const text of [label, caption])
        check(!(await page.getByText(text, { exact: true }).count()), 'Question disclosed during sign-in');
      await shot(page, 'anonymous-01-page');
    } finally {
      await page.close();
    }
  });

  stage('member and other account');
  const accounts = new Set([manager.accountId]);
  const member = await register(browser, 'member', destination, accounts);
  const privatePath = hidden ? path(hidden.realmId, hidden.questionId) : destination;
  const other = await register(browser, 'other', privatePath, accounts);
  const memberPage = member?.page;
  const memberReader = member?.reader;
  const outsider = other?.reader;
  stage('independent and banned member');
  if (memberPage && questionId) {
    await step('member: public inspection before joining offers no editing', async () => {
      await memberPage.getByRole('heading', { name: caption, exact: true }).waitFor();
      await noEditing(memberPage);
    });
  }
  if (hidden) {
    for (const [role, reader] of [
      ['member', memberReader],
      ['other', outsider],
    ] as const) {
      if (!reader) continue;
      await step(`${role}: protected definition is concealed without membership`, async () => {
        refused(await management(reader.client, hidden.realmId, hidden.questionId), 404, 'not_found');
      });
    }
    const page = other?.page;
    if (page) {
      await step('other: mounted page conceals the protected definition and actions', async () => {
        await button(page, 'Retry questions').waitFor();
        await noEditing(page);
        check(!(await page.getByText(privateLabel, { exact: true }).count()), 'Protected caption disclosed');
        await shot(page, 'other-01-page');
      });
    }
  }

  if (memberReader) {
    const { accountId, client } = memberReader;
    const realm = client.realms({ realmId });
    await step('member: join the public Realm', async () => {
      const joined = accepted(await realm.membership.post({}, command()), 202);
      check(joined.workflowId, 'Missing join workflow');
    });
    await step('member: manager observes the exact membership after join', async () => {
      const members = manager.client.realms({ realmId }).members;
      const deadline = Date.now() + 60_000;
      do {
        const roster = accepted(await members.get({ query: { accountId } }));
        if (
          roster.state === 'ready' &&
          roster.selected?.accountId === accountId &&
          roster.selected.membership === 'member'
        )
          return;
        await Bun.sleep(1000);
      } while (Date.now() < deadline);
      throw new WalkFailure('Membership did not settle');
    });
    if (questionId) {
      await step('member: inspect the public definition without permission to edit', async () => {
        const { question, actions, create } = await inspect(memberReader, realmId, questionId);
        check(
          create === null && actions.caption === null && actions.lifecycle === null && question.label === caption,
          'Unexpected member advice or caption',
        );
        refused(
          await client['rating-questions']({ questionId }).label.put(
            { expectedLabelRevision: question.labelRevision, label: 'Unauthorized change' },
            command(),
          ),
          403,
          'forbidden',
        );
      });
    }
    await step('manager: ban the member in the Realm', async () => {
      const { ban } = accepted(
        await manager.client.realms({ realmId }).bans({ accountId }).put({ reason: 'Walk fixture' }, command()),
      );
      check(ban.realmId === realmId && ban.accountId === accountId, 'Ban receipt does not match the member');
    });
    await step('member: join is refused after the ban', async () => {
      refused(await realm.membership.post({}, command()), 403, 'forbidden');
    });
  }

  stage('suspended account');
  if (outsider) {
    const { accountId, client } = outsider;
    await step('other: the current bearer reads the public directory without manager access', async () => {
      const page = accepted(await management(client, realmId));
      check(page.viewer.accountId === accountId && page.actions.create === null, 'Unexpected outsider access');
    });
    await step('manager: suspend the other account', async () => {
      const { suspension } = accepted(
        await manager.client.accounts({ accountId }).$suspend.post({ reason: 'Walk fixture' }, command()),
      );
      check(
        suspension.accountId === accountId && suspension.state === 'suspended' && suspension.receiptId,
        'Suspension receipt does not match the account',
      );
    });
    await step('other: suspension invalidates the same bearer', async () => {
      refused(await management(client, realmId), 401, 'invalid_credentials');
    });
  }

  stage('review pages');
  if (memberPage && questionId) {
    await step('member: public reading survives the ban without editing', async () => {
      await visit(memberPage, destination);
      await memberPage.getByRole('heading', { name: caption, exact: true }).waitFor();
      await noEditing(memberPage);
      await shot(memberPage, 'member-01-page');
    });
  }
  if (questionId) {
    await step('manager: restored definition is active with the corrected caption', async () => {
      await visit(managerPage, destination);
      await managerPage.getByRole('heading', { name: caption, exact: true }).waitFor();
      await button(managerPage, 'Retire question').waitFor();
      const history = managerPage.getByRole('region', { name: 'Caption history', exact: true });
      await history.getByText(label, { exact: true }).waitFor();
      await history.getByText(caption, { exact: true }).waitFor();
      await shot(managerPage, 'manager-02-final');
    });
  }
  record({
    step: 'journey: finished',
    ok: results.every((result) => result.ok),
    detail: { realmId, questionId: questionId ?? null, steps: results.length },
  });
}

const frontends = await startSeededWalkFrontends(root, stack);
try {
  const browser = await chromium.launch();
  try {
    await walk(browser);
  } finally {
    await browser.close();
  }
} finally {
  await frontends.stop();
  stage('closed');
}
