import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import data from './fixtures/content-user-cases.json';
import type {
  ApiResult,
  Citation,
  ContentUserCasesDriver,
  Figure,
  Fixture,
  PageFixture,
  PageRequest,
  Persona,
  Post,
  Sort,
  Thread,
} from './content-user-cases-driver';

setDefaultTimeout(120_000);
let driver: ContentUserCasesDriver;
let fixture: Fixture;
let current: ContentUserCasesDriver | undefined;
let serial: number;
beforeEach(async () => {
  const location = process.env.CONTENT_USER_CASES_DRIVER;
  if (!location) throw new Error('Content user cases driver is required');
  if (!isAbsolute(location) && !location.startsWith('file:')) {
    throw new Error('CONTENT_USER_CASES_DRIVER must be an absolute path or file URL');
  }
  const url = isAbsolute(location) ? pathToFileURL(location) : new URL(location);
  if (url.protocol !== 'file:') throw new Error('Content user cases driver must use a file URL');
  const binding = await import(url.href);
  if (typeof binding.createContentUserCasesDriver !== 'function') {
    throw new Error('Content user cases driver must export createContentUserCasesDriver');
  }
  current = driver = await binding.createContentUserCasesDriver();
  serial = 0;
});
async function provision() {
  fixture = await driver.provision();
  expect(fixture.voters).toHaveLength(data.personas.voters.length);
  expect(fixture.voters[0]!.id).toBe(fixture.reader.id);
  expect(fixture.priorVoters).toHaveLength(data.personas.priorVoters.length);
  expect(fixture.privateVoters).toHaveLength(data.personas.privateVoters.length);
  expect(fixture.priorSubjectIds).toHaveLength(data.subjects.priorSubjects.length);
  const voters = [...fixture.voters, ...fixture.priorVoters, ...fixture.privateVoters, fixture.unpublishedVoter];
  expect(new Set(voters.map((voter) => voter.id)).size).toBe(voters.length);
}
afterEach(async () => {
  const closing = current;
  current = undefined;
  await closing?.close();
});

const options = (actor = fixture.reader) => ({ actor, key: `"content-user-case-${++serial}"` });
const body = (text: string) => ({
  version: 'rezics-document-v1',
  profile: 'blocks',
  doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
});
function ok<T>(result: ApiResult<T>, status = 200): T {
  expect(result.response.status).toBe(status);
  expect(result.value).not.toBeNull();
  return result.value!;
}
async function concealed(result: ApiResult<unknown>) {
  expect(result.response.status).toBe(404);
  expect(result.value).toBeNull();
  expect(result.response.headers.get('content-type')).toContain('application/problem+json');
  expect(await result.response.clone().json()).toMatchObject({ status: 404 });
}
async function vote(actor: Persona, subjectId = fixture.subjectId, units = data.rating.thresholdVoteUnits) {
  const result = ok(await driver.putVote(subjectId, fixture.standardQuestionId, units, options(actor)));
  expect(result.units).toBe(units);
  expect(typeof result.at).toBe('string');
  expect(result.revision).toBeGreaterThan(0);
  return { ...result, subjectId, questionId: fixture.standardQuestionId };
}
const citation = (value: Citation): Citation => ({
  questionId: value.questionId,
  units: value.units,
  revision: value.revision,
});
async function review(
  actor = fixture.reader,
  input: {
    placeId?: string;
    subjectId?: string;
    visibility?: 'published' | 'draft' | 'protected';
    voteCitation?: Citation;
  } = {},
) {
  return ok(
    await driver.createThread(
      {
        placeId: input.placeId ?? fixture.globalContextId,
        title: `Controlled review ${++serial}`,
        kind: 'review',
        subjectId: input.subjectId ?? fixture.subjectId,
        body: body('Controlled review body'),
        licence: data.content.licences[0]!,
        visibility: input.visibility ?? 'published',
        ...(input.voteCitation ? { voteCitation: input.voteCitation } : {}),
      },
      options(actor),
    ),
    201,
  );
}
async function reviews() {
  const items: Thread[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = ok(
      await driver.subjectReviews(fixture.subjectId, fixture.globalContextId, {
        limit: data.content.pageLimit,
        ...(cursor ? { cursor } : {}),
      }),
    );
    expect(page.items.length).toBeLessThanOrEqual(data.content.pageLimit);
    items.push(...page.items);
    if (page.next === null) break;
    expect(cursors.has(page.next)).toBe(false);
    cursors.add(page.next);
    expect(cursors.size).toBeLessThan(30);
    cursor = page.next;
  } while (true);
  expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
  return { items, pages: cursors.size + 1 };
}
async function publishedReviews() {
  const originalVote = await vote(fixture.reader);
  const first = await review(fixture.reader, { voteCitation: citation(originalVote) });
  const rest: Thread[] = [];
  for (const actor of fixture.voters.slice(1)) rest.push(await review(actor));
  const changedVote = await vote(fixture.reader, fixture.subjectId, 18);
  return { originalVote, changedVote, first, visible: [first, ...rest] };
}

describe('review-from-vote', () => {
  beforeEach(provision);
  test('review-from-vote: PUT vote then POST review and change vote; anonymous reads correctly targeted reviews through every relay continuation', async () => {
    const { first, visible } = await publishedReviews();
    const other = await review(fixture.reader, { subjectId: fixture.otherSubjectId });
    await driver.effects('drain');
    const result = await reviews();
    expect(result.pages).toBeGreaterThan(1);
    expect(result.items.map((item) => item.id).sort()).toEqual(visible.map((item) => item.id).sort());
    expect(result.items.map((item) => item.id)).not.toContain(other.id);
    for (const item of result.items) {
      expect(item.kind).toBe('review');
      expect(item.subjectIds).toEqual([fixture.subjectId]);
      expect(item.placeId).toBe(fixture.globalContextId);
      expect(item.boardId).toBe(fixture.globalReviewPolicyId);
    }
    expect(result.items.find((item) => item.id === first.id)?.firstPost.id).toBe(first.firstPost.id);
    await driver.effects('replay');
    expect((await reviews()).items.map((item) => item.id).sort()).toEqual(visible.map((item) => item.id).sort());
  });

  test('review-from-vote: citation keeps its publication-time units and revision after the private vote changes', async () => {
    const { first, originalVote, changedVote } = await publishedReviews();
    expect(changedVote.revision).toBeGreaterThan(originalVote.revision);
    await driver.effects('drain');
    const listed = (await reviews()).items.find((item) => item.id === first.id)!;
    expect(listed.firstPost.voteCitation).toEqual(citation(originalVote));
    const exact = ok(await driver.readRevision(first.firstPost.id, first.firstPost.revisionId, null));
    expect(exact.voteCitation).toEqual(citation(originalVote));
    expect(ok(await driver.ownVote(fixture.subjectId, fixture.standardQuestionId, fixture.reader))).toEqual({
      units: changedVote.units,
      revision: changedVote.revision,
      at: changedVote.at,
    });
  });

  test('review-from-vote: hidden and protected posts stay out of public pages while immutable revisions and licences survive', async () => {
    const { first, originalVote, visible } = await publishedReviews();
    const draft = await review(fixture.outsider, { visibility: 'draft' });
    const protectedReview = await review(fixture.priorVoters[0]!, { visibility: 'protected' });
    const hidden = await review(fixture.moderator);
    ok(await driver.joinPrivateRealm(fixture.reader, options(fixture.moderator)), 202);
    await driver.effects('drain');
    const published = (await reviews()).items.find((item) => item.id === hidden.id);
    expect(published?.firstPost.id).toBe(hidden.firstPost.id);
    const privateReview = await review(fixture.reader, { placeId: fixture.privateRealmId });
    ok(await driver.takeDownPost(hidden.firstPost.id, options(fixture.moderator)));
    const before = ok(await driver.readRevision(first.firstPost.id, first.firstPost.revisionId, null));
    const revised = ok(
      await driver.revise(
        first.firstPost,
        {
          body: body('Controlled revised review body'),
          licence: data.content.licences[1]!,
        },
        options(),
      ),
    );
    expect(revised.revisionId).not.toBe(before.revisionId);
    await driver.effects('drain');
    const listed = await reviews();
    expect(listed.pages).toBeGreaterThan(1);
    expect(listed.items.map((item) => item.id).sort()).toEqual(visible.map((item) => item.id).sort());
    const privatePage = (actor: Persona | null) =>
      driver.subjectReviews(fixture.subjectId, fixture.privateRealmId, { limit: data.content.pageLimit }, actor);
    expect(ok(await privatePage(fixture.reader)).items.map((item) => item.id)).toEqual([privateReview.id]);
    expect(privateReview.placeId).toBe(fixture.privateRealmId);
    for (const viewer of [null, fixture.outsider]) await concealed(await privatePage(viewer));
    const privatePost = privateReview.firstPost;
    expect(ok(await driver.readPost(privatePost.id, fixture.reader)).revisionId).toBe(privatePost.revisionId);
    await concealed(await driver.readPost(privatePost.id, fixture.outsider));
    await concealed(await driver.readRevision(privatePost.id, privatePost.revisionId, fixture.outsider));
    for (const item of [draft, protectedReview, privateReview, hidden]) {
      await concealed(await driver.readPost(item.firstPost.id, null));
      await concealed(await driver.readRevision(item.firstPost.id, item.firstPost.revisionId, null));
      expect(JSON.stringify(listed.items)).not.toContain(item.firstPost.id);
    }
    expect(ok(await driver.readRevision(before.id, before.revisionId, null))).toEqual(before);
    expect(before).toMatchObject({
      licence: 'MIT',
      subjectIds: [fixture.subjectId],
      voteCitation: citation(originalVote),
    });
    expect(ok(await driver.readPost(before.id, null))).toMatchObject({
      revisionId: revised.revisionId,
      licence: 'CC-BY-4.0',
      subjectIds: [fixture.subjectId],
    });
  });
});

async function prior() {
  for (const subjectId of fixture.priorSubjectIds) {
    for (const actor of fixture.priorVoters) await vote(actor, subjectId, data.rating.priorVoteUnits);
  }
  await driver.effects('drain');
}
function context(figure: Figure, count: number) {
  expect(figure).toMatchObject({
    questionId: fixture.standardQuestionId,
    populationId: fixture.globalPopulationId,
    count,
    scale: { min: 0, max: 20, displayStep: 1 },
  });
}
async function matchingFigures(subjectId: string, count: number) {
  const page = await driver.subjectFigure(subjectId, null);
  const card = await driver.searchCard(subjectId, null);
  const figure = ok(page);
  context(figure, count);
  expect(ok(card)).toEqual({ subjectId, figure });
  for (const { response } of [page, card])
    expect(await response.clone().text()).not.toContain(fixture.privateRealmId);
  return figure;
}
function noNumber(figure: Figure) {
  expect(['insufficient_data', 'updating']).toContain(figure.state);
  expect(figure.mean).toBeNull();
  expect(figure.score).toBeNull();
}

describe('subject-rating-context', () => {
  beforeEach(provision);
  test('subject-rating-context: subject page and search card agree on standard question Global population units and count with a real prior', async () => {
    await prior();
    for (const actor of fixture.voters) await vote(actor);
    await driver.effects('drain');
    const figure = await matchingFigures(fixture.subjectId, data.rating.threshold);
    expect(figure.state).toBe('ready');
    expect(figure.mean).toBe(4);
    expect(typeof figure.score).toBe('number');
    expect(figure.score!).toBeGreaterThan(4);
    expect(figure.score!).toBeLessThan(6);
  });

  test('subject-rating-context: below threshold and unpublished updates honestly show insufficient data or updating without a number', async () => {
    await prior();
    for (const actor of fixture.voters.slice(0, 4)) await vote(actor, fixture.belowThresholdSubjectId);
    await driver.effects('drain');
    noNumber(await matchingFigures(fixture.belowThresholdSubjectId, 4));
    await driver.effects('pause');
    // Pending votes are not a licence to fabricate an already-published number.
    await vote(fixture.unpublishedVoter, fixture.belowThresholdSubjectId, 20);
    noNumber(ok(await driver.subjectFigure(fixture.belowThresholdSubjectId, null)));
    noNumber(ok(await driver.searchCard(fixture.belowThresholdSubjectId, null)).figure);
    ok(await driver.suspend(fixture.unpublishedVoter, options(fixture.moderator)));
    await driver.effects('drain');
    noNumber(await matchingFigures(fixture.belowThresholdSubjectId, 4));
    await vote(fixture.voters[4]!, fixture.belowThresholdSubjectId);
    await driver.effects('drain');
    const ready = await matchingFigures(fixture.belowThresholdSubjectId, 5);
    expect(ready.state).toBe('ready');
    expect(ready.mean).toBe(4);
  });

  test('subject-rating-context: only the reader can obtain their own vote and public consumers expose no individual vote', async () => {
    const own = await vote(fixture.reader);
    expect(ok(await driver.ownVote(fixture.subjectId, fixture.standardQuestionId, fixture.reader))).toEqual({
      units: own.units,
      revision: own.revision,
      at: own.at,
    });
    for (const viewer of [null, fixture.outsider]) {
      const result = await driver.ownVote(fixture.subjectId, fixture.standardQuestionId, viewer);
      expect(result.response.status).toBe(viewer === null ? 401 : 404);
      expect(result.value).toBeNull();
      expect(result.response.headers.get('content-type')).toContain('application/problem+json');
      expect(await result.response.clone().text()).not.toContain(fixture.reader.id);
    }
    await driver.effects('drain');
    for (const result of [
      await driver.subjectFigure(fixture.subjectId, null),
      await driver.searchCard(fixture.subjectId, null),
    ]) {
      ok<unknown>(result);
      const wire = await result.response.clone().text();
      expect(wire).not.toContain(fixture.reader.id);
      expect(wire).not.toContain('voteCitation');
    }
  });

  test('subject-rating-context: an extreme private Realm population never substitutes for or moves the public Global figure', async () => {
    await prior();
    for (const actor of fixture.voters) await vote(actor);
    // Realm membership segments these SAME Global votes; it never creates extra votes.
    for (const actor of fixture.privateVoters) await vote(actor, fixture.subjectId, data.rating.privateVoteUnits);
    await driver.effects('drain');
    const before = await matchingFigures(fixture.subjectId, 15);
    expect(before.mean).toBe(8);
    for (const actor of fixture.privateVoters) {
      ok(await driver.joinPrivateRealm(actor, options(fixture.moderator)), 202);
    }
    await driver.effects('drain');
    const privateFigure = ok(await driver.realmFigure(fixture.subjectId, fixture.privateRealmId, fixture.moderator));
    expect(privateFigure).toMatchObject({
      population: fixture.privateRealmId,
      count: 10,
      mean: 20,
      freshness: { updating: false },
    });
    expect(privateFigure.histogram?.[20]).toBe(10);
    for (const viewer of [null, fixture.outsider]) {
      const result = await driver.realmFigure(fixture.subjectId, fixture.privateRealmId, viewer);
      const empty = {
        population: fixture.privateRealmId,
        count: 0,
        freshness: { asOf: null, updating: false },
      };
      expect(ok(result)).toEqual(empty);
      expect(await result.response.clone().json()).toEqual({
        subject: fixture.subjectId,
        question: fixture.standardQuestionId,
        figures: [empty],
      });
    }
    expect(await matchingFigures(fixture.subjectId, 15)).toEqual(before);
  });
});

async function pageData(fixture: PageFixture, visibility: 'public' | 'protected') {
  const { realmId } = ok(await driver.createRealm(visibility, options(fixture.moderator)), 201);
  const threads: Thread[] = [];
  const posts: Post[] = [];
  for (let i = 0; i < 5; i++) {
    const thread = ok(
      await driver.createThread(
        {
          placeId: realmId,
          title: `Controlled barrier thread ${++serial}`,
          kind: 'discussion',
          subjectId: fixture.subjectId,
          body: body('Controlled barrier opening'),
          licence: 'MIT',
          visibility: 'published',
        },
        options(fixture.author),
      ),
      201,
    );
    threads.push(thread);
    posts.push(thread.firstPost);
    for (let j = 0; j < 5; j++) {
      posts.push(
        ok(
          await driver.createPost(
            {
              threadId: thread.id,
              body: body(`Controlled barrier reply ${j}`),
              licence: 'MIT',
            },
            options(fixture.author),
          ),
          201,
        ),
      );
    }
  }
  await driver.effects('drain');
  return { realmId, threads, posts };
}
async function pageCase(kind: Sort | 'posts', visibility: 'public' | 'protected') {
  const fixture = await driver.provisionPages();
  // A separate Realm keeps the first and continuation mutations independent.
  for (const continuation of [false, true]) {
    const setup = await pageData(fixture, visibility);
    let request: PageRequest =
      kind === 'posts'
        ? { kind: 'posts', threadId: setup.threads[0]!.id, actor: fixture.reader, limit: 2 }
        : { kind: 'threads', realmId: setup.realmId, sort: kind, actor: fixture.reader, limit: 2 };
    const first = ok(await driver.page(request));
    expect(first.items).toHaveLength(2);
    expect(first.next).toEqual(expect.any(String));
    let baseline = first;
    const ids = first.items.map((item) => item.id);
    if (continuation) {
      request = { ...request, cursor: first.next! };
      baseline = ok(await driver.page(request));
      expect(baseline.items).toHaveLength(2);
      ids.push(...baseline.items.map((item) => item.id));
    }
    expect(new Set(ids).size).toBe(ids.length);
    const seeded =
      kind === 'posts' ? setup.posts.filter((post) => post.threadId === setup.threads[0]!.id) : setup.threads;
    expect(seeded.map((item) => item.id)).toEqual(expect.arrayContaining(ids));
    const control = await driver.holdPage(request);
    try {
      await control.reached;
    } finally {
      await control.release();
    }
    expect(ok(await control.response)).toEqual(baseline);
    const held = await driver.holdPage(request);
    try {
      await held.reached;
      if (visibility === 'public') {
        ok(await driver.removeRealm(setup.realmId, options(fixture.moderator)));
      } else {
        ok(await driver.revokeRealmRead(setup.realmId, fixture.reader, options(fixture.moderator)));
      }
    } finally {
      await held.release();
    }
    const result = await held.response;
    await concealed(result);
    const raw = await result.response.clone().json();
    function noMaterial(value: unknown) {
      if (value === null || typeof value !== 'object') return;
      for (const [name, child] of Object.entries(value)) {
        if (
          /^(?:items|threads|posts|count|total|totalCount|summary|sources?|cursor|next|nextCursor)$/i.test(name)
        ) {
          expect(child === null || child === 0 || (Array.isArray(child) && child.length === 0)).toBe(true);
        }
        noMaterial(child);
      }
    }
    noMaterial(raw);
    const wire = `${JSON.stringify(raw)} ${JSON.stringify([...result.response.headers])}`;
    const secrets = [
      setup.realmId,
      'reactionCounts',
      fixture.subjectId,
      first.next!,
      baseline.next,
      ...setup.threads.flatMap((thread) => [thread.id, thread.boardId, thread.title]),
      ...setup.posts.flatMap((post) => [post.id, post.revisionId]),
      'Controlled barrier opening',
      'Controlled barrier reply',
    ];
    for (const secret of secrets) if (secret) expect(wire).not.toContain(secret);
  }
}

describe('late-board-revocation-pages', () => {
  for (const visibility of ['public', 'protected'] as const) {
    for (const sort of ['hot', 'active', 'newest', 'posts'] as const) {
      test(`late-board-revocation-pages: signed-in ${visibility} ${sort} pages before and after late Realm access loss`, async () => {
        await pageCase(sort, visibility);
      });
    }
  }
});
