import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { BrowserContext, Locator, Page } from 'playwright';
import { expect as browserExpect } from 'playwright/test';
import { grantOrdinaryOwnerActions } from '../../../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import {
  communityOwnerActions,
  questionRealmOwnerScopes,
  seedCommunityEntities,
  seedQuestionRealm,
  type CommunityFixture,
} from '../../scripts/first-public-scope-fixture.ts';
import {
  communityKernel,
  probeSignIn,
  publicFields,
  sourceRevision,
  walkCommunityPath,
} from '../../scripts/first-public-scope-walk.ts';
import { readWebTestSelectionContext, webTestNamePatterns } from '../../scripts/selection.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { waitForRealmMembership } from './native-realms-spaces-fixture.ts';
import type { AnsweredThreadEntry } from './question-answered-board.ts';
import { runHiddenAnswerJourney } from './question-hidden-answer.ts';
import { joinQuestionRealm, openJoinedRealmActions, openQuestionFromRealm } from './question-realm-browser.ts';
import { answerQuestionAndReturn, type AnsweredBoardEntry } from './question-reply-return.ts';
import type { ThreadRowActivationPhase } from './question-thread-tap-observation.ts';
import { startNativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('first-public native community');
const evidencePath = resolve(import.meta.dir, '../../../../.temp/web-walk/community-native-host/evidence.json');
// Realm creation checks the host Space and Context before reading back the newly created Realm.
const ownerScopes = [
  'subject:create',
  'thread:create',
  'space:manage',
  'context:read',
  'realm:read',
  ...communityOwnerActions,
];
const rosterScopes = ['realm:read', 'realm:manage'];
const cases = [
  ['W29', 'W29 browses Global discussions, publishes a Thread and verifies its exact mounted reply'],
  ['W31', 'W31 adds the exact Realm member'],
  ['CI-QA-01', 'CI-QA-01 joins a Realm and returns to the same Post and selected answer revision'],
  ['CI-QA-02', 'CI-QA-02 recovers a withdrawn accepted answer without disclosing its reply'],
] as const;
type Case = (typeof cases)[number][0];
const pattern = webTestNamePatterns(readWebTestSelectionContext()?.normalizedArgv ?? []).at(-1);
const nameFilter = pattern === undefined ? undefined : new RegExp(pattern);
const selected = cases.filter(([, name]) => !nameFilter || nameFilter.test(name)).map(([id]) => id);
type Origins = Parameters<typeof communityKernel>[0];
type Result = {
  status: 'PASS' | 'FAIL';
  elapsedMs: number;
  stage?: string;
  evidence?: unknown;
};
type SetupObservation = {
  action: string;
  method?: string;
  status?: number;
  problem?: string;
  returned?: boolean;
  account?: 'expected' | 'unexpected';
  mismatch?: string;
};

let source: string;
let setup = 'native stack';
let auth: NativeAuthStack;
let stack: Awaited<ReturnType<typeof startNativeWebStack>>;
let origins: Origins;
let seed: CommunityFixture;
let questionRealm: Awaited<ReturnType<typeof seedQuestionRealm>>;
let questionActors: { aliceId: string; bobId: string };
let signIn: Awaited<ReturnType<typeof probeSignIn>>;
const results: Partial<Record<Case, Result>> = {};
const setupTrace: SetupObservation[] = [];
const knownProblems = new Set([
  'authentication_required',
  'conflict',
  'deadline_exceeded',
  'dependency_unavailable',
  'forbidden',
  'idempotency_conflict',
  'invalid_credentials',
  'invalid_request',
  'not_found',
  'platform_closed',
  'rate_limited',
]);

function observeSetup(action: string, method?: string): SetupObservation {
  const observation = { action, ...(method === undefined ? {} : { method }) };
  if (setupTrace.length < 24) setupTrace.push(observation);
  return observation;
}

function observeStatus(observation: SetupObservation, status: number, body: unknown) {
  observation.status = status;
  if (status < 400) return;
  const code = body && typeof body === 'object' && 'code' in body ? body.code : undefined;
  observation.problem = typeof code === 'string' && knownProblems.has(code) ? code : 'unclassified';
}

const seedActions: Record<string, string> = {
  'POST subjects': 'create Concept',
  'GET subjects': 'read public Concept',
  'POST boards': 'create Global Board',
  'GET boards': 'read public Board directory',
  'POST threads': 'create Thread opening',
  'POST spaces': 'create Space',
  'POST realms': 'create public Realm',
  'GET spaces': 'read public Space and Realm',
};

async function retain() {
  await mkdir(dirname(evidencePath), { recursive: true, mode: 0o700 });
  await writeFile(
    evidencePath,
    `${JSON.stringify({ source, scope: 'community-native-host', selected, setup, setupTrace, results }, null, 2)}\n`,
    { mode: 0o600 },
  );
}

function bearer(persona: { authorization: string }): string {
  if (!persona.authorization.startsWith('Bearer ')) throw new Error('Native Auth returned an invalid credential');
  return persona.authorization.slice('Bearer '.length);
}

async function activePersona(persona: 'alice' | 'bob'): Promise<CommunityFixture['owner']> {
  const credential = observeSetup(`resolve ${persona} through native Auth`);
  const { accountId, email } = await stack.authPersona(persona).catch((error: unknown) => {
    credential.returned = false;
    throw error;
  });
  credential.returned = true;
  const observation = observeSetup(`read ${persona} public identity`, 'GET');
  const { status, value } = await communityKernel(origins, 'GET', '/v1/accounts', { query: { ids: accountId } }).catch(
    (error: unknown) => {
      observation.returned = false;
      throw error;
    },
  );
  observeStatus(observation, status, value);
  const account = Array.isArray(value.accounts) && value.accounts.length === 1 ? value.accounts[0] : undefined;
  const checks = {
    status: status === 200,
    exactAccount: account?.id === accountId,
    active: account?.state === 'active',
    actor: account?.kind === 'actor',
    ordinary: account?.automated === false,
    handle: typeof account?.handle === 'string' && account.handle.length > 0,
  };
  const failed = Object.entries(checks).find(([, ok]) => !ok);
  if (failed) {
    observation.account = 'unexpected';
    observation.mismatch = failed[0];
    throw new Error('Native fixture account did not match its current public identity');
  }
  observation.account = 'expected';
  return { accountId, email, handle: account.handle };
}

async function grantCommunitySetup(accountId: string, actions: readonly string[]) {
  await grantOrdinaryOwnerActions({
    accountId,
    actions,
    async post({ path, body, idempotencyKey }) {
      const observation = observeSetup(`grant ${body.actions[0]}`, 'POST');
      const response = await stack.kernel(
        path,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(idempotencyKey) },
          body: JSON.stringify(body),
        },
        'governor',
      );
      observation.status = response.status;
      if (response.status >= 400 && response.headers.get('content-type')?.startsWith('application/problem+json'))
        observeStatus(observation, response.status, await response.json().catch(() => null));
      else await response.body?.cancel();
      return { status: response.status, text: '' };
    },
  });
}

nativeBeforeAll(lifecycle, 600_000, async () => {
  source = await sourceRevision();
  await retain();
  try {
    const mountedCreation = selected.includes('W29') || selected.includes('CI-QA-01');
    const questionBoard = selected.includes('CI-QA-01') || selected.includes('CI-QA-02');
    stack = await startNativeWebStack({
      localShowcaseBoardCreation: true,
      ...(mountedCreation || questionBoard ? { bundledClient: true } : {}),
      ...(mountedCreation ? { observeThreadCreation: true } : {}),
    });
    setup = 'native Auth Pages';
    auth = await startAuthStack(stack);
    origins = {
      web: new URL(stack.web).origin,
      kernel: stack.kernelOrigin,
      native: stack.authIssuer,
      issuer: auth.origin,
    };
    setup = 'current fixture identities';
    const [owner, outsider] = await Promise.all([activePersona('alice'), activePersona('bob')]);
    if (owner.accountId === outsider.accountId) throw new Error('Community fixture actors were not distinct');
    if (questionBoard) {
      setup = 'public question Realm';
      questionActors = { aliceId: owner.accountId, bobId: outsider.accountId };
      const editor = await stack.authPersona('editor');
      if ([owner.accountId, outsider.accountId].includes(editor.accountId))
        throw new Error('The Realm fixture owner must be separate from both question participants');
      await grantCommunitySetup(editor.accountId, ['realm:create']);
      const creator = await stack.authPersona('editor', [...questionRealmOwnerScopes, 'board:read']);
      if (creator.accountId !== editor.accountId) throw new Error('Native Auth changed the Realm fixture owner');
      questionRealm = await seedQuestionRealm(async (method, path, options) => {
        const observation = observeSetup(`question Realm ${path.split('/')[2]}`, method);
        const response = await communityKernel(origins, method, path, options);
        observeStatus(observation, response.status, response.value);
        return response;
      }, bearer(creator));
      setup = 'owner enables answers on questions in this Realm';
      const policy = observeSetup(setup, 'PUT');
      const { status, value } = await communityKernel(
        origins,
        'PUT',
        `/v1/publication-places/${questionRealm.realmId}/answer-policy`,
        { bearer: bearer(creator), body: { mode: 'questions', expectedRevision: 0 } },
      );
      observeStatus(policy, status, value);
      if (status !== 204) throw new Error('The Realm owner could not enable answers on questions');
    }
    if (selected.includes('W29') || selected.includes('W31')) {
      setup = 'governor grants';
      await grantCommunitySetup(owner.accountId, communityOwnerActions);
      setup = 'scoped creator credential';
      const credential = observeSetup('reissue Alice creator authorization');
      const creator = await stack.authPersona('alice', ownerScopes);
      credential.account = creator.accountId === owner.accountId ? 'expected' : 'unexpected';
      if (creator.accountId !== owner.accountId) throw new Error('Native Auth changed the community creator');
      setup = 'native community entities';
      seed = {
        owner,
        outsider,
        ...(await seedCommunityEntities(
          async (method, path, options) => {
            const action = seedActions[`${method} ${path.split('/')[2]}`] ?? 'other native seed request';
            const observation = observeSetup(action, method);
            const result = await communityKernel(origins, method, path, options);
            observeStatus(observation, result.status, result.value);
            return result;
          },
          bearer(creator),
          owner.accountId,
        )),
      };
    }
    setup = 'sign-in readiness';
    signIn = await probeSignIn(origins);
    if (!signIn.ok) throw new Error('Native community sign-in prerequisites unavailable');
    setup = 'ready';
  } catch {
    throw new Error(`Native community setup stopped at ${setup}. See retained community evidence.`);
  } finally {
    await retain();
  }
});
nativeAfterAll(lifecycle, 240_000);

async function prepareThreadCreation(placeId: string, title: string, authorId: string) {
  const offset = (await stack.sampleKernelRequests()).length;
  return async () => {
    const deadline = performance.now() + 30_000;
    do {
      const requests = await settledWithin(stack.sampleKernelRequests(), 2_000);
      const submissions = requests
        ?.slice(offset)
        .filter(({ fixtureRequest, method, url }) => !fixtureRequest && method === 'POST' && url === '/v1/threads');
      const accepted = submissions?.filter(({ responseStatus }) => responseStatus === 201) ?? [];
      if (accepted.length > 1) throw new Error('The mounted composer returned multiple native creations');
      if (accepted.length === 1) {
        const { authorization, threadCreation } = accepted[0]!;
        const { id, postId, revisionId, location } = threadCreation ?? {};
        if (
          !authorization ||
          !id ||
          !postId ||
          !revisionId ||
          location !== `/v1/threads/${id}` ||
          threadCreation?.placeId !== placeId ||
          threadCreation?.title !== title ||
          threadCreation?.authorId !== authorId
        )
          throw new Error('The accepted native Thread did not match the exact signed-in composer');
        return { id, postId, revisionId };
      }
      const rejected = submissions?.find(({ responseStatus }) => responseStatus !== undefined);
      if (rejected) throw new Error(`Kernel refused the mounted composer (HTTP ${rejected.responseStatus})`);
      await Bun.sleep(250);
    } while (performance.now() < deadline);
    throw new Error('Kernel did not return an accepted Thread before the deadline');
  };
}

function questionInput(phone: boolean) {
  async function activate(locator: Locator, recordPhase?: (phase: ThreadRowActivationPhase) => void) {
    recordPhase?.('visible');
    await locator.waitFor({ state: 'visible' });
    await browserExpect(locator).toHaveAccessibleName(/\S/u);
    recordPhase?.('enabled');
    await browserExpect(locator).toBeEnabled({ timeout: 25_000 });
    if (phone) {
      recordPhase?.('tap');
      await locator.tap();
    } else {
      recordPhase?.('focus');
      await locator.focus();
      if (!(await locator.evaluate((element) => document.activeElement === element)))
        throw new Error('The journey’s keyboard control could not take focus');
      recordPhase?.('keyboard');
      await locator.page().keyboard.press('Enter');
    }
  }
  async function typeText(locator: Locator, text: string, phase?: (phase: string) => void) {
    phase?.('editor-visible');
    await locator.waitFor({ state: 'visible' });
    phase?.('editor-named');
    await browserExpect(locator).toHaveAccessibleName(/\S/u);
    phase?.('editor-focus');
    if (phone) await locator.tap();
    else await locator.focus();
    const original = phase ? await locator.elementHandle() : undefined;
    try {
      if (original) {
        phase?.('editor-focused-and-editable');
        await browserExpect(locator).toBeFocused();
        await browserExpect(locator).toBeEditable();
      }
      const keyboard = locator.page().keyboard;
      phase?.('editor-select');
      await keyboard.press('Control+a');
      phase?.('editor-input');
      if (phone) await keyboard.insertText(text);
      else await keyboard.type(text);
      if (original) {
        phase?.('editor-still-mounted');
        await browserExpect(locator).toBeVisible();
        if (!(await locator.evaluate((current, previous) => current === previous && current.isConnected, original)))
          throw new Error('The reply editor changed while typing');
      }
    } finally {
      await original?.dispose();
    }
  }
  return { activate, typeText, touch: phone };
}

async function leaveQuestionRealm(
  page: Page,
  home: string,
  actor: 'alice' | 'bob',
  activate: (control: Locator) => Promise<void>,
) {
  await page.goto(home, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const { leave } = await openJoinedRealmActions(page, activate);
  await activate(leave);
  await waitForRealmMembership(stack, questionRealm.realmId, actor, 'none');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const membership = page
    .locator('[data-slot="realm-home-presentation"]')
    .getByRole('region', { name: 'Membership', exact: true })
    .and(page.locator('[data-member-state="none"]'));
  await membership.getByRole('button', { name: 'Join', exact: true }).waitFor({ state: 'visible' });
}

async function runQuestionJourney() {
  const evidence: unknown[] = [];
  let answeredThreadEntry: AnsweredThreadEntry | undefined;
  let answeredBoardEntry: AnsweredBoardEntry | undefined;
  let stage = 'open the ordinary Auth sessions';
  try {
    for (const device of ['desktop-keyboard', 'phone-touch'] as const) {
      const phone = device === 'phone-touch';
      answeredThreadEntry = undefined;
      answeredBoardEntry = undefined;
      const mark = (value: string) => {
        stage = `${device}: ${value}`;
        console.info(`[CI-QA-01] ${stage}`);
      };
      const options = phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : undefined;
      mark('auth-alice-context');
      const askerContext = await auth.newContext('alice', options);
      try {
        mark('auth-bob-context');
        const responderContext = await auth.newContext('bob', options);
        try {
          const asker = (
            await auth.signIn('alice', {
              context: askerContext,
              onStage: (operation) => mark(`auth-alice-${operation}`),
            })
          ).continueOnPage();
          const responder = (
            await auth.signIn('bob', {
              context: responderContext,
              onStage: (operation) => mark(`auth-bob-${operation}`),
            })
          ).continueOnPage();
          mark('auth-confirm-distinct-sessions');
          if (askerContext === responderContext) throw new Error('The asker and responder shared a browser session');
          if (phone && !(await asker.evaluate(() => navigator.maxTouchPoints > 0 && window.innerWidth === 390)))
            throw new Error('The phone journey did not have a touch viewport');
          for (const page of [asker, responder]) page.setDefaultTimeout(25_000);
          const input = questionInput(phone);
          const question = await openQuestionFromRealm({
            page: asker,
            web: origins.web,
            fixture: questionRealm,
            ...input,
            waitForMembership: (expected) => waitForRealmMembership(stack, questionRealm.realmId, 'alice', expected),
            observeCreation: (placeId, title) => prepareThreadCreation(placeId, title, questionActors.aliceId),
            stage: mark,
          });
          const home = await joinQuestionRealm({
            page: responder,
            web: origins.web,
            fixture: questionRealm,
            activate: input.activate,
            waitForMembership: (expected) => waitForRealmMembership(stack, questionRealm.realmId, 'bob', expected),
            stage: mark,
          });
          const recorded = await answerQuestionAndReturn({
            stack,
            origins,
            asker,
            responder,
            ...questionActors,
            placeId: questionRealm.realmId,
            subjectId: questionRealm.subjectId,
            question,
            input,
            stage: mark,
            recordAnsweredBoardEntry(entry) {
              answeredBoardEntry = entry;
              console.info(`[CI-QA-01] ${device}: answered-board-entry ${JSON.stringify(entry)}`);
            },
            recordAnsweredThreadEntry(entry) {
              answeredThreadEntry = entry;
              console.info(`[CI-QA-01] ${device}: answered-thread-entry ${JSON.stringify(entry)}`);
            },
          });
          evidence.push({ device, ...recorded, openingRevisionId: question.openingRevisionId });
          if (!phone) {
            mark('restore nonmember standing before the independent phone walk');
            await leaveQuestionRealm(asker, home, 'alice', input.activate);
            await leaveQuestionRealm(responder, home, 'bob', input.activate);
          }
        } finally {
          await responderContext.close();
        }
      } finally {
        await askerContext.close();
      }
    }
    return {
      realmId: questionRealm.realmId,
      subjectId: questionRealm.subjectId,
      walks: evidence,
    };
  } catch (error) {
    throw Object.assign(new Error('The mounted question journey did not complete', { cause: error }), {
      stage,
      observed: {
        completedWalks: evidence,
        realmId: questionRealm.realmId,
        subjectId: questionRealm.subjectId,
        ...(answeredThreadEntry ? { answeredThreadEntry } : {}),
        ...(answeredBoardEntry ? { answeredBoardEntry } : {}),
      },
    });
  }
}

for (const [id, name] of cases) {
  nativeTest(
    name,
    id === 'CI-QA-01' ? 540_000 : 300_000,
    async () => {
      const started = performance.now();
      let anonymous: BrowserContext | undefined;
      try {
        if (id === 'CI-QA-01') {
          const evidence = await runQuestionJourney();
          results[id] = { status: 'PASS', elapsedMs: Math.round(performance.now() - started), evidence };
          return;
        }
        if (id === 'CI-QA-02') {
          const evidence = await runHiddenAnswerJourney({ stack, auth, fixture: questionRealm });
          results[id] = { status: 'PASS', elapsedMs: Math.round(performance.now() - started), evidence };
          return;
        }
        anonymous = await auth.newContext('anonymous');
        const page = await anonymous.newPage();
        page.setDefaultTimeout(60_000);
        const evidence = await walkCommunityPath(id, {
          stack: origins,
          seed,
          page,
          signIn,
          community: {
            async ownerContext() {
              await anonymous?.close();
              anonymous = undefined;
              return auth.newContext('alice');
            },
            submitOwnerSignIn: (page) => auth.submitSignIn(page, 'alice'),
            prepareThreadCreation,
            async observeRosterRead(realmId) {
              if (
                !(await settledWithin(
                  stack.syncKernelRequests().then(() => true),
                  5_000,
                ))
              )
                return null;
              return stack
                .kernelRequests()
                .filter(
                  (request) =>
                    !request.fixtureRequest &&
                    request.method === 'GET' &&
                    request.url.split('?')[0] === `/v1/realms/${realmId}/members`,
                )
                .slice(0, 6)
                .map(({ responseStatus }) => responseStatus ?? null);
            },
            async observeSelectedRoster(realmId, accountId) {
              const timeout = 2_000;
              const signal = AbortSignal.timeout(timeout);
              return settledWithin(
                (async () => {
                  const owner = await stack.authPersona('alice', rosterScopes);
                  signal.throwIfAborted();
                  const query = new URLSearchParams({ accountId });
                  const response = await stack.kernel(
                    `/v1/realms/${realmId}/members?${query}`,
                    { headers: { authorization: owner.authorization }, signal },
                    'alice',
                  );
                  const value = (await response.json().catch(() => null)) as {
                    state?: unknown;
                    selected?: { accountId?: unknown; membership?: unknown };
                  } | null;
                  return {
                    status: response.status,
                    state: value?.state === 'ready' || value?.state === 'preparing' ? value.state : 'other',
                    exactAccount: value?.selected?.accountId === accountId,
                    membership:
                      value?.selected?.membership === 'member' || value?.selected?.membership === 'none'
                        ? value.selected.membership
                        : 'other',
                  } as const;
                })(),
                timeout,
              );
            },
            async freshOutsider() {
              const outsider = await stack.authPersona('bob', rosterScopes);
              return { accountId: outsider.accountId, bearer: bearer(outsider) };
            },
          },
        });
        results[id] = {
          status: 'PASS',
          elapsedMs: Math.round(performance.now() - started),
          evidence: publicFields(evidence),
        };
      } catch (error) {
        const { stage, observed } = (error ?? {}) as { stage?: unknown; observed?: unknown };
        results[id] = {
          status: 'FAIL',
          elapsedMs: Math.round(performance.now() - started),
          stage: typeof stage === 'string' ? stage.slice(0, 120) : 'anonymous or mounted boundary',
          evidence: publicFields(observed),
        };
        throw new Error(`${id} failed at ${results[id]?.stage}. See retained community evidence.`);
      } finally {
        try {
          await anonymous?.close();
        } finally {
          await retain();
        }
      }
    },
    lifecycle,
  );
}
