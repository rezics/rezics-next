import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Locator, Page } from 'playwright';
import en from '../messages/en.json';
import { walkWebsiteIdentity } from '../scripts/walk-website';
import { fromPlainText } from '@rezics/document';
import { installedRatingsPage, walkWorkingDirectory } from '../scripts/seeded-content-ratings-reviews-walk.ts';

test('the walk uses the installed standard question and Global population from Web', () => {
  if (process.env.REZICS_RATINGS_WALK !== '1')
    console.log('skip: seeded ratings walk requires REZICS_RATINGS_WALK=1 on a walk stack');
  expect(walkWorkingDirectory()).toBe(resolve(import.meta.dir, '..'));
  expect(installedRatingsPage()).toEqual({
    questionId: '00000000-0000-7000-8000-000000000001',
    population: '00000000-0000-8000-8000-000000000000',
  });
});

/**
 * Seeded ratings and reviews walk. It runs only inside `dev-stack.ts walk` with native and browser acceptance (see
 * `scripts/seeded-content-ratings-reviews-walk.ts`). Native checks use real HTTP commands with Bearer personas and
 * independent readback; browser checks follow the served Subject, My ratings, review and recorded revision.
 * Evidence and screenshots are written under `.temp/ratings-walk/`.
 */
const root = resolve(import.meta.dir, '../../..');
const evidenceDir = join(root, '.temp/ratings-walk');
const seedPath = join(root, '.temp/cross-media-seed/result.json');
const { questionId: standardQuestion, population: globalPopulation } = installedRatingsPage();
const signupTurnstile = 'rezics-local-signup';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const launchLocales = ['en', 'zh-Hant', 'ja'] as const;
const widths = [390, 1440] as const;
const themes = ['light', 'dark'] as const;
const walkRequested = process.env.REZICS_RATINGS_WALK === '1';
if (walkRequested && !process.env.REZICS_LOCAL_STACK_KERNEL_ORIGIN)
  throw new Error('REZICS_RATINGS_WALK requires the walk stack origins from dev-stack.ts walk');
const walk = walkRequested ? test : test.skip;

type Json = Record<string, any>;
type Stack = { web: string; issuer: string; kernel: string };
type Persona = { label: string; bearer: string; accountId: string };
type BrowserExpect = typeof import('playwright/test').expect;
type Credentials = { email: string; password: string };
type Scale = { min: number; max: number; displayStep: number };
type Citation = { questionId: string; units: number; revision: number };

function loopback(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run this walk through dev-stack.ts walk`);
  const url = new URL(value);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password)
    throw new Error(`${name} must be an unauthenticated loopback HTTP origin`);
  return url.origin;
}

/** Idempotency-Key is a structured-field string, so every command key travels quoted. */
async function kernel(
  stack: Stack,
  method: string,
  path: string,
  options: {
    bearer?: string;
    body?: unknown;
    query?: Record<string, string>;
    key?: string;
    observation?: unknown;
  } = {},
): Promise<{ status: number; value: Json }> {
  const url = new URL(path, stack.kernel);
  for (const [name, value] of Object.entries(options.query ?? {})) url.searchParams.set(name, value);
  const response = await fetch(url, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(60_000),
    headers: {
      ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()) }),
      ...(options.observation === undefined ? {} : { 'x-rating-observation': JSON.stringify(options.observation) }),
      ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  let value: Json = {};
  if (text) {
    try {
      value = JSON.parse(text) as Json;
    } catch {
      value = { raw: text.slice(0, 200) };
    }
  }
  return { status: response.status, value };
}

function requireStatus(result: { status: number; value: Json }, label: string, expected = 200): Json {
  if (result.status !== expected)
    throw new Error(`${label} returned HTTP ${result.status}: ${JSON.stringify(result.value).slice(0, 400)}`);
  return result.value;
}

async function authenticate(stack: Stack, label: string, accountId: string, credentials: Credentials): Promise<Persona> {
  const identity = await walkWebsiteIdentity(stack, credentials);
  expect(identity.accountId).toBe(accountId);
  const { bearer } = identity;
  const own = requireStatus(await kernel(stack, 'GET', '/v1/me/rating-votes', { bearer }), `${label} own-votes page`);
  expect(own.viewer?.accountId).toBe(accountId);
  return { label, accountId, bearer };
}

/** Ordinary voters use the registration route with the local verification stub, then the same sign-in as the developer. */
async function registerVoter(stack: Stack, label: string): Promise<Persona> {
  const handle = `${label}${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const email = `${handle}@example.test`;
  const password = `ratings walk password ${label} 2026`;
  const response = await fetch(`${stack.issuer}/signup`, {
    method: 'POST',
    redirect: 'manual',
    headers: { origin: stack.issuer, 'content-type': 'application/json' },
    body: JSON.stringify({
      key: crypto.randomUUID(),
      handle,
      email,
      password,
      turnstile_token: signupTurnstile,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (response.status !== 201) throw new Error(`${label} registration returned HTTP ${response.status}`);
  const { accountId } = (await response.json()) as { accountId: string };
  expect(accountId).toMatch(uuidPattern);
  return authenticate(stack, label, accountId, { email, password });
}

function workIdentity(seed: Json, provider: string, externalId: string): string | null {
  for (const entry of Array.isArray(seed.readings) ? seed.readings : []) {
    if (entry?.source !== provider || entry.externalId !== externalId) continue;
    const id = entry.subject?.subject?.id;
    if (typeof id === 'string' && uuidPattern.test(id)) return id;
  }
  for (const entry of Array.isArray(seed.workLinks) ? seed.workLinks : []) {
    const source = entry?.source;
    if (source?.provider !== provider || source.externalId !== externalId) continue;
    const id = source.subject?.subjectId;
    if (typeof id === 'string' && uuidPattern.test(id)) return id;
  }
  return null;
}

async function readVote(stack: Stack, persona: Persona, subjectId: string): Promise<Json | null> {
  const result = await kernel(stack, 'GET', `/v1/subjects/${subjectId}/ratings/${standardQuestion}/vote`, {
    bearer: persona.bearer,
  });
  if (result.status === 404) {
    expect(result.value.code).toBe('not_found');
    return null;
  }
  return requireStatus(result, `${persona.label} vote readback`);
}

async function putVote(
  stack: Stack,
  persona: Persona,
  subjectId: string,
  units: number,
  extra: { key?: string; observation?: unknown } = {},
): Promise<Json> {
  const vote = requireStatus(
    await kernel(stack, 'PUT', `/v1/subjects/${subjectId}/ratings/${standardQuestion}/vote`, {
      bearer: persona.bearer,
      body: { units },
      ...extra,
    }),
    `${persona.label} vote ${units}`,
  );
  expect(vote.units).toBe(units);
  expect(vote.revision).toBeGreaterThan(0);
  return vote;
}

function questionObservation(subjectId: string, question: Json) {
  return {
    subjectId,
    question: {
      id: question.id,
      revision: question.revision,
      grain: question.grain,
      meaning: question.meaning ?? question.label,
      scale: question.scale,
    },
  };
}

async function aggregateFigure(stack: Stack, subjectId: string, population: string, bearer?: string): Promise<Json> {
  const value = requireStatus(
    await kernel(stack, 'GET', `/v1/subjects/${subjectId}/ratings`, {
      bearer,
      query: { question: standardQuestion, population },
    }),
    `aggregate ${population}`,
  );
  expect(value).toMatchObject({ subject: subjectId, question: standardQuestion });
  expect(value.figures).toHaveLength(1);
  const [figure] = value.figures;
  expect(figure.population).toBe(population);
  return figure;
}

async function pollUntil<T>(label: string, read: () => Promise<T>, done: (value: T) => boolean, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  let last = await read();
  while (!done(last)) {
    if (Date.now() > deadline) throw new Error(`${label} did not settle: ${JSON.stringify(last).slice(0, 300)}`);
    await Bun.sleep(1_500);
    last = await read();
  }
  return last;
}

async function publicFigure(stack: Stack, subjectId: string): Promise<Json> {
  const { figure } = requireStatus(await kernel(stack, 'GET', `/v1/subjects/${subjectId}/figure`), 'public figure');
  expect(figure).toMatchObject({ questionId: standardQuestion, populationId: globalPopulation });
  return figure;
}

function publishedFigure(stack: Stack, subjectId: string, votes: number[]) {
  // The installed question stores half points. Wait for the exact update, even when the vote count is unchanged.
  const mean = Number((votes.reduce((sum, units) => sum + units, 0) / (2 * votes.length)).toFixed(4));
  return pollUntil(
    `public figure for ${votes.length} votes with mean ${mean}`,
    () => publicFigure(stack, subjectId),
    (figure) => figure.state === 'ready' && figure.count === votes.length && figure.mean === mean,
    180_000,
  );
}

function loopbackOnly(route: import('playwright').Route) {
  const url = new URL(route.request().url());
  return url.hostname === '127.0.0.1' || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
}

const workRatings = '#work-ratings';
const personalRating = `${workRatings} details[data-slot="book-rating-personal"]`;
const publicRating = `${workRatings} [data-slot="public-rating-figure"]`;

async function openRating(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const personal = page.locator(personalRating);
  await personal.waitFor();
  if ((await personal.getAttribute('open')) === null) await personal.locator('summary').click();
  return personal;
}

async function signInFromSubject(
  page: Page,
  stack: Stack,
  credentials: Credentials,
  accountId: string,
  subjectPath: string,
) {
  await page.goto(`${stack.web}/en/${subjectPath}`, { waitUntil: 'domcontentloaded' });
  const rating = await openRating(page);
  const target = new URL(page.url()).pathname;
  const link = rating.getByRole('link', { name: en.account_sign_in, exact: true });
  expect(await link.getAttribute('href')).toBe(`/auth/sign-in?return_to=${encodeURIComponent(target)}`);
  try {
    await link.click();
    await page.waitForURL((url) => url.origin === stack.issuer && url.pathname === '/login');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(credentials.email);
    await page.locator('input[name="password"]').fill(credentials.password);
    const [signedIn, callback] = await Promise.all([
      page
        .waitForResponse((r) => r.url() === `${stack.issuer}/signin` && r.request().method() === 'POST')
        .then(async (response) => response.status() === 200 && (await response.json()).account_id === accountId),
      page.waitForResponse((r) => {
        const url = new URL(r.url());
        return url.origin === stack.web && url.pathname === '/auth/callback';
      }),
      page.getByRole('button', { name: 'Sign in', exact: true }).click(),
    ]);
    if (!signedIn || callback.status() !== 303) throw new Error();
    await page.waitForURL((url) => url.origin === stack.web && url.pathname === target);
    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === '__Host-rezics_session');
    if (!session?.httpOnly || !session.secure || session.domain !== new URL(stack.web).hostname) throw new Error();
  } catch {
    throw new Error('Served sign-in did not establish the developer session and return to the rated Subject');
  }
}

// The midpoint is also the unrated thumb position. Move from an endpoint so choosing it creates a draft.
async function setSlider(thumb: Locator, units: number, scale: Scale, expect: BrowserExpect) {
  const presses = (units - scale.min) / scale.displayStep;
  if (!Number.isInteger(presses) || presses < 0 || units > scale.max) throw new Error('Rating is outside the grid');
  await thumb.press('Home');
  for (let index = 0; index < presses; index++) await thumb.press('ArrowRight');
  await expect(thumb).toHaveAttribute('aria-valuenow', String(units));
}

/** Screenshots are the reviewable evidence for the served path; the readiness selector must be on the page. */
async function capturePage(
  page: Page,
  stack: Stack,
  path: string,
  locale: string,
  width: number,
  theme: (typeof themes)[number],
  evidence: Json,
  view:
    | { name: 'anonymous-subject'; mean: number }
    | { name: 'developer-subject'; mean: number; own: number }
    | { name: 'developer-my-ratings'; row: string; own: number },
) {
  const { name } = view;
  const ready = view.name === 'developer-my-ratings' ? view.row : publicRating;
  await page.context().addCookies([{ name: 'rezics_theme', value: theme, url: stack.web }]);
  await page.setViewportSize({ width, height: 1000 });
  await page.emulateMedia({ colorScheme: theme });
  const response = await page.goto(`${stack.web}/${locale}/${path}`, { waitUntil: 'domcontentloaded' });
  if (response?.status() !== 200)
    throw new Error(`${name} ${locale} ${width}px ${theme} returned HTTP ${response?.status()}`);
  const content = page.locator(ready);
  await content.waitFor({ state: 'visible', timeout: 90_000 });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const root = page.locator('html');
  expect(await root.getAttribute('lang')).toBe(locale);
  expect(await root.evaluate((node, theme) => node.classList.contains(theme), theme)).toBe(true);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  if (view.name === 'developer-my-ratings') {
    expect(await content.innerText()).toContain(`${number.format(view.own)} / ${number.format(20)}`);
  } else {
    await content.getByText(number.format(view.mean), { exact: true }).waitFor();
    if (view.name === 'developer-subject') {
      const personal = await openRating(page);
      const thumb = personal.getByRole('slider');
      await thumb.waitFor();
      expect(await thumb.getAttribute('aria-valuenow')).toBe(String(view.own));
      expect(await thumb.getAttribute('aria-valuetext')).toBe(`${number.format(view.own / 2)} / ${number.format(10)}`);
    }
  }
  await content.scrollIntoViewIfNeeded();
  const file = `screenshots/${name}-${locale}-${width}-${theme}.png`;
  await page.screenshot({ path: join(evidenceDir, file) });
  (evidence.screenshots as string[]).push(file);
  (evidence.pages as Json[]).push({ persona: name.split('-')[0], locale, width, theme, path, ready, file });
}

async function createRealm(stack: Stack, owner: Persona, visibility: 'public' | 'protected'): Promise<string> {
  const { realm } = requireStatus(
    await kernel(stack, 'POST', '/v1/realms', {
      bearer: owner.bearer,
      body: {
        title: visibility === 'protected' ? 'Ratings walk protected ratings' : 'Ratings walk reviews',
        visibility,
        contextId: globalPopulation,
      },
    }),
    `${visibility} Realm creation`,
    201,
  );
  expect(realm.realmId).toMatch(uuidPattern);
  expect(realm.visibility).toBe(visibility);
  return realm.realmId;
}

async function reviewAndInspectCitation(
  stack: Stack,
  developer: Persona,
  subjectId: string,
  cited: Json,
  changedUnits: number,
  page: Page,
  evidence: Json,
  step: (name: string) => void,
) {
  const placeId = await createRealm(stack, developer, 'public');
  step('public-review-realm-created');
  const citation: Citation = { questionId: standardQuestion, units: cited.units, revision: cited.revision };
  const body = 'This original review cites the current vote of its author.';
  const created = requireStatus(
    await kernel(stack, 'POST', '/v1/threads', {
      bearer: developer.bearer,
      body: {
        placeId,
        kind: 'review',
        title: 'Ratings walk review citing a vote',
        body: fromPlainText(body),
        licence: 'CC-BY-4.0',
        subjectId,
        visibility: 'published',
        voteCitation: citation,
      },
    }),
    'vote-citing review create',
    201,
  );
  const { id: threadId, firstPost } = created.thread;
  expect(threadId).toMatch(uuidPattern);
  expect(firstPost.id).toMatch(uuidPattern);
  expect(firstPost.revisionId).toMatch(uuidPattern);
  const review = {
    id: threadId,
    placeId,
    kind: 'review',
    authorId: developer.accountId,
    visibility: 'published',
    subjectIds: [subjectId],
    firstPost: { id: firstPost.id, revisionId: firstPost.revisionId, voteCitation: citation },
  };
  expect(created.thread).toMatchObject(review);
  evidence.native.review = { threadId, placeId, postId: firstPost.id, revisionId: firstPost.revisionId, citation };
  step('review-published-citing-vote');
  expect(cited.units).not.toBe(changedUnits);
  await putVote(stack, developer, subjectId, changedUnits);
  const changed = await readVote(stack, developer, subjectId);
  if (changed?.units !== changedUnits) throw new Error('Changed vote readback does not match its command');
  step('vote-changed-after-review');
  const threadRead = requireStatus(
    await kernel(stack, 'GET', `/v1/threads/${threadId}`, { bearer: developer.bearer }),
    'review readback',
  );
  expect(changed.revision).toBeGreaterThan(citation.revision);
  expect(threadRead.thread).toMatchObject(review);
  const publicReview = requireStatus(await kernel(stack, 'GET', `/v1/threads/${threadId}`), 'anonymous review');
  expect(publicReview.thread).toMatchObject(review);
  evidence.native.reviewAfterVoteChange = {
    recordedCitation: publicReview.thread.firstPost.voteCitation,
    currentVote: { units: changed.units, revision: changed.revision },
  };
  step('review-citation-preserved');

  await page.goto(`${stack.web}/en/threads/${threadId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const context = page.getByRole('region', { name: en.thread_review_details_heading, exact: true });
  const source = context.locator(
    `[data-review-citation-post="${firstPost.id}"][data-review-citation-revision="${firstPost.revisionId}"]`,
  );
  const value = en.home_feed_review_cited_units.replace('{units}', String(citation.units));
  await source.getByText(value, { exact: true }).waitFor();
  await source.getByText(en.conversation_inspect_citation, { exact: true }).click();
  const revision = en.thread_review_vote_revision.replace('{revision}', String(citation.revision));
  await source.getByText(revision, { exact: true }).waitFor();
  await source.getByText(standardQuestion, { exact: true }).waitFor();
  const recorded = source.getByRole('link', { name: en.exact_revision_heading, exact: true });
  const path = `/en/posts/${firstPost.id}/revisions/${firstPost.revisionId}`;
  expect(await recorded.getAttribute('href')).toBe(path);
  await recorded.click();
  await page.waitForURL(stack.web + path);
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const exact = page.getByRole('region', { name: en.exact_revision_heading, exact: true });
  await exact.getByText(body, { exact: true }).waitFor();
  await exact.getByRole('button', { name: en.thread_provenance_heading, exact: true }).click();
  await exact.getByText(firstPost.revisionId, { exact: true }).waitFor();
  const units = en.discussion_provenance_details_rating_units.replace('{units}', String(citation.units));
  await exact.getByText(units, { exact: true }).waitFor();
  step('anonymous-review-and-recorded-revision');
}

walk(
  'seeded ratings and reviews walk: native votes, reviews, figures and served browser paths',
  async () => {
    const stack: Stack = {
      web: loopback('REZICS_LOCAL_STACK_WEB_ORIGIN'),
      issuer: loopback('REZICS_LOCAL_STACK_ISSUER_ORIGIN'),
      kernel: loopback('REZICS_LOCAL_STACK_KERNEL_ORIGIN'),
    };
    await mkdir(join(evidenceDir, 'screenshots'), { recursive: true });
    const sourceRevision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: root }).stdout.toString().trim();
    const evidence: Json = {
      sourceRevision,
      stack,
      seedExit: process.env.REZICS_RATINGS_WALK_SEED_EXIT ?? null,
      sequence: [] as string[],
      native: {} as Json,
      pages: [] as Json[],
      screenshots: [] as string[],
      notWalked: [
        'Full VNDB/Bangumi/MAL/AniList list-import apply: no private provider export on this stack; vote HTTP observation and 503 mapping are the original authorized vote transactions',
        'Fifty-vote Bayesian prior: native public-figure suite; this walk uses HTTP-created voters for the work threshold and a protected Realm contrast',
      ],
      defects: [] as string[],
    };
    const step = (name: string) => (evidence.sequence as string[]).push(name);
    const persist = async (name: string) =>
      writeFile(join(evidenceDir, name), `${JSON.stringify(evidence, null, 2)}\n`);

    try {
      expect(process.cwd()).toBe(walkWorkingDirectory());
      let password: string;
      try {
        password = JSON.parse(await readFile(join(root, '.temp/local-stack/keys.json'), 'utf8')).password;
        if (typeof password !== 'string' || !password) throw new Error();
      } catch {
        throw new Error('Missing or invalid walk developer credentials');
      }
      const seed = JSON.parse(await readFile(seedPath, 'utf8')) as Json;
      const subjectId = workIdentity(seed, 'vndb', 'v2002');
      const bangumiId = workIdentity(seed, 'bangumi', '10380');
      if (!subjectId) throw new Error('Seed result has no native identity for VNDB v2002 (Steins;Gate)');
      evidence.native.identities = { vndbSteinsGate: subjectId, bangumiSteinsGate: bangumiId };
      step('identities');

      const accountId = process.env.REZICS_DEV_PERSONA_ACCOUNT;
      if (!accountId || !uuidPattern.test(accountId)) throw new Error('Missing provisioned developer identity');
      const credentials = { email: 'developer@rezics.test', password };
      const developer = await authenticate(stack, 'developer', accountId, credentials);
      step('developer-bearer');

      const question = requireStatus(
        await kernel(stack, 'GET', `/v1/rating-questions/${standardQuestion}`),
        'standard rating question',
      );
      expect(question.id).toBe(standardQuestion);
      const scale = question.scale as Scale;
      expect(scale).toEqual({ min: 0, max: 20, displayStep: 1 });
      evidence.native.scale = scale;
      expect(await readVote(stack, developer, subjectId)).toBeNull();
      const before = await publicFigure(stack, subjectId);
      expect(before).toMatchObject({ count: 0, state: 'insufficient_data', mean: null, score: null });
      evidence.native.figureBefore = { count: before.count, state: before.state };
      step('anonymous-figure-before');

      const voters: Persona[] = [];
      for (const label of ['voterone', 'votertwo', 'voterthree', 'voterfour', 'voterfive']) {
        voters.push(await registerVoter(stack, label));
      }
      step('independent-voters-registered');
      const voteUnits: Record<string, number> = {};
      for (const [index, voter] of voters.entries()) {
        const units = (index + 1) * 3;
        await putVote(stack, voter, subjectId, units);
        voteUnits[voter.label] = units;
      }
      for (const voter of voters) {
        const readback = await readVote(stack, voter, subjectId);
        if (readback?.units !== voteUnits[voter.label])
          throw new Error(
            `${voter.label} independent readback is ${readback?.units}, expected ${voteUnits[voter.label]}`,
          );
      }
      evidence.native.voterUnits = voteUnits;
      step('independent-voters-counted');

      const counted = await publishedFigure(stack, subjectId, Object.values(voteUnits));
      evidence.native.figureAfterVoters = { count: counted.count, state: counted.state, mean: counted.mean };
      step('figure-ready-after-threshold');

      const observation = questionObservation(subjectId, question);
      const observedKey = crypto.randomUUID();
      const observed = await putVote(stack, voters[0]!, subjectId, voteUnits[voters[0]!.label]!, {
        key: observedKey,
        observation,
      });
      const replayed = await putVote(stack, voters[0]!, subjectId, voteUnits[voters[0]!.label]!, {
        key: observedKey,
        observation,
      });
      expect(replayed).toEqual(observed);
      evidence.native.sameHomeObservation = { units: observed.units, revision: observed.revision };
      step('same-home-observation-commit-and-replay');

      const realmMember = await registerVoter(stack, 'realmmember');
      const outsider = await registerVoter(stack, 'outsider');
      const people = [developer, ...voters, realmMember, outsider];
      expect(new Set(people.map((person) => person.accountId)).size).toBe(people.length);
      const privateRealmId = await createRealm(stack, developer, 'protected');
      requireStatus(
        await kernel(stack, 'POST', `/v1/realms/${privateRealmId}/members`, {
          bearer: developer.bearer,
          body: { accountId: realmMember.accountId },
        }),
        'realm member add',
        202,
      );
      await pollUntil(
        'Realm membership',
        async () => kernel(stack, 'GET', `/v1/realms/${privateRealmId}/members/me`, { bearer: realmMember.bearer }),
        (result) => result.status === 200 && result.value.state === 'member',
        180_000,
      );
      const memberUnits = 18;
      await putVote(stack, realmMember, subjectId, memberUnits);
      const globalVotes = [...Object.values(voteUnits), memberUnits];
      const globalAfterRealm = await pollUntil(
        'Global population includes the new member',
        () => aggregateFigure(stack, subjectId, globalPopulation),
        (figure) => figure.count === counted.count + 1 && !figure.freshness.updating,
        180_000,
      );
      const realmAsMember = await pollUntil(
        'Protected population includes the new member',
        () => aggregateFigure(stack, subjectId, privateRealmId, realmMember.bearer),
        (figure) => figure.count === 1 && !figure.freshness.updating,
        180_000,
      );
      const realmAsOutsider = await aggregateFigure(stack, subjectId, privateRealmId, outsider.bearer);
      const realmAnonymous = await aggregateFigure(stack, subjectId, privateRealmId);
      const realmAsModerator = await aggregateFigure(stack, subjectId, privateRealmId, developer.bearer);
      expect(realmAsOutsider).toMatchObject({
        population: privateRealmId,
        count: 0,
        freshness: { asOf: null, updating: false },
      });
      expect(realmAnonymous).toMatchObject({
        population: privateRealmId,
        count: 0,
        freshness: { asOf: null, updating: false },
      });
      expect(realmAsModerator.count as number).toBe(realmAsMember.count);
      evidence.native.realmFigures = {
        realmId: privateRealmId,
        global: { count: globalAfterRealm.count },
        member: { count: realmAsMember.count },
        outsider: { count: realmAsOutsider.count },
        anonymous: { count: realmAnonymous.count },
        moderator: { count: realmAsModerator.count },
      };
      step('protected-realm-versus-global');

      const realmQuestion = requireStatus(
        await kernel(stack, 'POST', `/v1/realms/${privateRealmId}/rating-questions`, {
          bearer: developer.bearer,
          body: {
            meaning: 'Evaluate the translation independently of the source work.',
            label: 'Translation quality',
            grain: 'work',
            scale: { min: 0, max: 10, displayStep: 1 },
          },
        }),
        'Realm question creation',
        201,
      );
      expect(realmQuestion.id).toMatch(uuidPattern);
      expect(realmQuestion.realmId).toBe(privateRealmId);
      const extraVote = `/v1/subjects/${subjectId}/ratings/${realmQuestion.id}/vote`;
      const command = {
        bearer: realmMember.bearer,
        body: { units: 8 },
        key: crypto.randomUUID(),
        observation: questionObservation(subjectId, realmQuestion),
      };
      const first = requireStatus(await kernel(stack, 'PUT', extraVote, command), 'conditional vote', 503);
      expect(first).toMatchObject({ code: 'atomic_guard_unavailable', retryable: true });
      const retry = requireStatus(await kernel(stack, 'PUT', extraVote, command), 'exact retry', 503);
      expect(retry).toMatchObject({ code: 'atomic_guard_unavailable', retryable: true });
      requireStatus(await kernel(stack, 'GET', extraVote, { bearer: realmMember.bearer }), 'no applied vote', 404);
      evidence.native.atomicGuard = { questionId: realmQuestion.id, first, retry };
      step('atomic-guard-unavailable-http-retry');

      // Browser: an anonymous reader sees the served Subject before the developer votes.
      const loadRequire = createRequire(join(root, 'apps/web/package.json'));
      const { chromium } = loadRequire('playwright') as typeof import('playwright');
      const { expect: pwExpect } = loadRequire('playwright/test') as typeof import('playwright/test');
      await mkdir('/tmp/rw', { recursive: true, mode: 0o700 });
      const subjectPath = `subjects/${subjectId}`;
      const ownRow = `[data-own-vote-target="${subjectId}"][data-own-vote-question="${standardQuestion}"]`;
      const { min: low, max: top } = scale;
      const middle = (low + top) / 2;
      const published = await publishedFigure(stack, subjectId, globalVotes);
      const browser = await chromium.launch({ headless: true, env: { ...process.env, TMPDIR: '/tmp/rw' } });
      try {
        const anonymous = await browser.newContext({ locale: 'en-US' });
        const anonymousPage = await anonymous.newPage();
        anonymousPage.setDefaultTimeout(60_000);
        await anonymousPage.route('**/*', loopbackOnly);
        for (const locale of launchLocales)
          for (const width of widths)
            for (const theme of themes)
              await capturePage(anonymousPage, stack, subjectPath, locale, width, theme, evidence, {
                name: 'anonymous-subject',
                mean: published.mean,
              });
        const guestRating = await openRating(anonymousPage);
        await guestRating.locator('a[href^="/auth/sign-in?"]').waitFor();
        expect(await anonymousPage.locator(workRatings).getByRole('slider').count()).toBe(0);
        step('anonymous-subject-served');

        // Browser: the developer signs in through the served Auth pages and uses the shared rating control.
        const member = await browser.newContext({ locale: 'en-US' });
        const page = await member.newPage();
        page.setDefaultTimeout(60_000);
        await page.route('**/*', loopbackOnly);
        await signInFromSubject(page, stack, credentials, developer.accountId, subjectPath);
        step('developer-sign-in-served');
        const personal = await openRating(page);
        const thumb = personal.getByRole('slider', { name: question.label, exact: true });
        const save = personal.getByRole('button', { name: en.subject_rating_control_save, exact: true });
        const clear = personal.getByRole('button', { name: en.subject_rating_control_clear, exact: true });
        await pwExpect(thumb).toHaveAttribute('aria-valuetext', en.subject_rating_control_unrated, { timeout: 60_000 });
        const rate = async (units: number) => {
          await setSlider(thumb, units, scale, pwExpect);
          await save.click();
          const saved = await pollUntil(
            `developer readback ${units}`,
            () => readVote(stack, developer, subjectId),
            (value) => value?.units === units,
            60_000,
          );
          await pwExpect(clear).toBeEnabled({ timeout: 60_000 });
          await pwExpect(save).toBeDisabled();
          if (!saved) throw new Error('Developer vote missing after save');
          return saved;
        };
        await rate(top);
        step('developer-rated-through-control');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await openRating(page);
        await pwExpect(thumb).toHaveAttribute('aria-valuenow', String(top), { timeout: 60_000 });
        step('developer-reload-keeps-own-vote');
        await page.goto(`${stack.web}/en/library/ratings`, { waitUntil: 'domcontentloaded' });
        const row = page.locator(ownRow);
        const details = row.getByRole('button', { name: en.library_my_ratings_inspect, exact: true });
        await pwExpect(details).toHaveAccessibleDescription(new RegExp(`\\b${top} / ${scale.max}$`), {
          timeout: 60_000,
        });
        step('developer-my-ratings-lists-vote');
        await row.getByRole('heading').getByRole('link').click();
        await page.waitForURL((url) => url.origin === stack.web && url.pathname.startsWith(`/en/${subjectPath}/`));
        await openRating(page);
        await pwExpect(thumb).toHaveAttribute('aria-valuenow', String(top), { timeout: 60_000 });
        await rate(low);
        step('developer-changed-vote');
        await clear.click();
        await pollUntil(
          'developer readback after clear',
          () => readVote(stack, developer, subjectId),
          (value) => value === null,
          60_000,
        );
        await pwExpect(thumb).toHaveAttribute('aria-valuetext', en.subject_rating_control_unrated, { timeout: 60_000 });
        await pwExpect(clear).toBeDisabled();
        step('developer-cleared-vote');
        const saved = await rate(middle);
        const afterSave = await publishedFigure(stack, subjectId, [...globalVotes, middle]);
        step('developer-reapplied-vote');
        for (const locale of launchLocales)
          for (const width of widths)
            for (const theme of themes) {
              await capturePage(page, stack, subjectPath, locale, width, theme, evidence, {
                name: 'developer-subject',
                mean: afterSave.mean,
                own: middle,
              });
              await capturePage(page, stack, 'library/ratings', locale, width, theme, evidence, {
                name: 'developer-my-ratings',
                row: ownRow,
                own: middle,
              });
            }
        step('developer-served-captured');
        await reviewAndInspectCitation(stack, developer, subjectId, saved, top, anonymousPage, evidence, step);
      } finally {
        await browser.close();
      }

      // Counted results: the Subject figure and the Search card must agree on the same independent readback.
      const figure = await publishedFigure(stack, subjectId, [...globalVotes, top]);
      evidence.native.figureFinal = { count: figure.count, state: figure.state, mean: figure.mean };
      step('subject-figure-counted');
      const searched = await pollUntil(
        'Search card for the rated Subject',
        async () => {
          const result = await kernel(stack, 'POST', '/v1/subjects:search', {
            body: { text: 'Steins;Gate', limit: 100, sort: 'relevance' },
          });
          if (result.status === 503 && result.value.code === 'index_not_ready') return null;
          const { subjects } = requireStatus(result, 'subject search');
          return subjects.find((subject: Json) => subject.id === subjectId)?.figure ?? null;
        },
        (value) => value?.count === figure.count && value.state === figure.state && value.mean === figure.mean,
        180_000,
      );
      expect(searched).toEqual(figure);
      evidence.native.searchFigure = searched;
      step('search-card-matches-subject-figure');

      const suspended = voters[1]!;
      expect((await readVote(stack, suspended, subjectId))?.units).toBe(voteUnits[suspended.label]);
      const suspension = await kernel(stack, 'POST', `/v1/accounts/${suspended.accountId}:suspend`, {
        bearer: developer.bearer,
        body: { reason: 'Ratings walk suspended voter' },
      });
      const { suspension: outcome } = requireStatus(suspension, 'suspend one counted voter');
      expect(outcome).toMatchObject({ accountId: suspended.accountId, state: 'suspended' });
      evidence.native.suspension = { status: suspension.status, state: outcome.state };
      await pollUntil(
        'suspended vote eligibility',
        () =>
          kernel(stack, 'GET', `/v1/subjects/${subjectId}/ratings/${standardQuestion}/vote`, {
            bearer: suspended.bearer,
          }),
        (result) => result.status === 401 && result.value.code === 'invalid_credentials',
        180_000,
      );
      const remaining = voters.filter((person) => person !== suspended).map((person) => voteUnits[person.label]!);
      const afterSuspend = await publishedFigure(stack, subjectId, [...remaining, memberUnits, top]);
      evidence.native.figureAfterSuspend = { count: afterSuspend.count, state: afterSuspend.state };
      step('suspended-voter-removed-from-figure');
    } catch (error) {
      evidence.defects.push(error instanceof Error ? error.message : String(error));
      await persist('failing.json');
      throw error;
    }
    await persist('passing.json');
  },
  3_600_000,
);
