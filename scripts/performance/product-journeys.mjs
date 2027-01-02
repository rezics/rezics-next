// One bounded, destructive diagnostic on a restored private population. Never print fixture or response data.
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { closeSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { documentVersion, normalizeDocument, serializeDocument } from '@rezics/document';
import { CONTENT_REACTION_KINDS } from '../../services/kernel/src/content/contract/bounds.ts';
import {
  clientOccupancy,
  replayJourneys,
  scoreJourneys,
} from '../../services/kernel/test/performance/support/scheduled-journeys.ts';
import { productHttpFailure } from './product-failure.mjs';
import { offeredByOperation, productArrivals } from './arrival-budget.js';
import {
  bookJourneyEvidenceText,
  bookJourneySearchBody,
  matchesBookJourneyPage,
  validateBookJourneyFixture,
} from './book-journey.js';

const wikiBudgetMs = 100;
const voterCount = 10;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const hash = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
class OutcomeError extends Error {}
function requireResult(valid, reason) {
  if (!valid) throw new OutcomeError(reason);
}

function validate({ blockId, accounts, thread, posts, chapter, books }) {
  requireResult(uuid(blockId), 'Need a block UUID');
  requireResult(
    Array.isArray(accounts) &&
      accounts.length >= voterCount &&
      accounts.every((a) => uuid(a.id) && typeof a.bearer === 'string' && a.bearer.trim()) &&
      new Set(accounts.map((a) => a.id)).size === accounts.length &&
      new Set(accounts.map((a) => a.bearer)).size === accounts.length,
    'Need ten distinct signed voters',
  );
  requireResult(
    uuid(thread) &&
      Array.isArray(posts) &&
      posts.length === 21 &&
      posts.every((p) => uuid(p.id) && uuid(p.revisionId) && hash(p.sha256)) &&
      new Set(posts.map((p) => p.id)).size === posts.length,
    'Need the opening and twenty ordered replies',
  );
  requireResult(
    [chapter.catalogue, chapter.occurrence, chapter.publication, chapter.post, chapter.revision].every(uuid) &&
      hash(chapter.sha256) &&
      typeof chapter.language === 'string' &&
      chapter.language.length > 0,
    'Invalid chapter reference',
  );
  validateBookJourneyFixture(books);
}

function matchesPost(post, expected, thread) {
  return (
    post?.threadId === thread &&
    post.id === expected.id &&
    post.revisionId === expected.revisionId &&
    post.availability === 'available' &&
    post.sha256 === expected.sha256 &&
    digest(serializeDocument(post.body)) === expected.sha256
  );
}

// Restored arms see the same write bodies and command keys even when a prior dispatch is lost.
export function productCommandKey(blockId, operation, i) {
  return digest([blockId, operation, i].join('/')).slice(0, 32);
}

// One opening upvote per voter. Compare actual dispatch and acknowledgement
// order, independent of planned arrivals and other viewers' writes.
export function openingVoteWindows() {
  const states = Array(voterCount).fill('initial');
  return {
    dispatch(index) {
      states[index] = 'uncertain';
      return () => {
        states[index] = 'acknowledged';
      };
    },
    read(index) {
      const atStart = states[index];
      return (choice) => {
        requireResult(choice === null || CONTENT_REACTION_KINDS.includes(choice), 'thread private choice');
        // A lost response does not prove rollback. An overlapping visit can
        // legitimately precede or follow the write. Later accounts have no baseline.
        if (!atStart || atStart === 'uncertain' || states[index] !== atStart) return;
        requireResult((choice === 'upvote') === (atStart === 'acknowledged'), 'thread private choice');
      };
    },
  };
}

function actions(origin, { blockId, accounts, thread, posts, chapter, books }, overviews, evidence) {
  const admission = 'X-Rezics-Book-Detail-Admission';
  const call = async (path, { method = 'GET', actor, body, key, headers, status = 200 } = {}) => {
    const response = await fetch(origin + path, {
      method,
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
      headers: {
        ...headers,
        ...(actor && { Authorization: 'Bearer ' + actor.bearer }),
        ...(key && { 'Idempotency-Key': JSON.stringify(key) }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    if (response.status !== status) throw new OutcomeError(productHttpFailure(response.status, bytes));
    return { value: JSON.parse(bytes.toString('utf8')), bytes, headers: response.headers };
  };
  const detail = async (id, type, expected, credit) => {
    const { bytes, value } = await call('/v1/subjects/' + id, {
      headers: { 'Accept-Language': 'zh-Hant,en', ...(credit && { [admission]: credit }) },
    });
    requireResult(value.subject?.id === id && value.subject.type === type && digest(bytes) === expected, 'detail');
  };
  const openBook = async (i) => {
    const row = books.cases[i % books.cases.length];
    const page = async (ids, cursor) => {
      const result = await call('/v1/subjects:search', {
        method: 'POST',
        body: bookJourneySearchBody(row, row.text, row.first.length, cursor),
      });
      requireResult(
        matchesBookJourneyPage(result.value, ids, cursor !== undefined) &&
          result.value.hits.every((hit) => digest(bookJourneyEvidenceText(hit)) === row.evidenceSha256[hit.key.id]),
        'rank',
      );
      return result;
    };
    const first = await page(row.first);
    const cursor = first.value.next;
    return async (selected) => {
      const second = await page(row.second, cursor);
      selected();
      await detail(row.second[0], 'schema:Book', row.detailSha256, second.headers.get(admission));
    };
  };
  const postPath = '/v1/posts/' + posts[0].id;
  const votes = openingVoteWindows();
  return {
    async forum(i) {
      const index = i % accounts.length;
      const actor = accounts[index];
      const verifyVote = votes.read(index);
      const { value, headers } = await call('/v1/threads/' + thread + '/reading-page', { actor });
      const page = [value.thread.firstPost, ...value.replies.items];
      requireResult(
        value.target.threadId === thread &&
          value.viewer.id === actor.id &&
          headers.get('cache-control') === 'private, no-store',
        'thread viewer',
      );
      requireResult(
        page.length === posts.length && page.every((post, index) => matchesPost(post, posts[index], thread)),
        'thread content',
      );
      requireResult(value.actions.reply.state === 'available', 'thread reply');
      requireResult(value.watch.state === 'current', 'thread watch');
      for (const key of ['authors', 'actions', 'reactions', 'slowMode'])
        requireResult(value.currentness[key] === 'current', 'thread ' + key);
      verifyVote(value.thread.firstPost.viewerReaction);
    },
    async wiki(i) {
      const visit = overviews[i % overviews.length];
      const { value, headers } = await call('/v1/pages:read', { method: 'POST', body: visit.body });
      const { valid, children } = visit.observe(value);
      evidence.wikiVisits[i].children = children;
      requireResult(valid && headers.get('cache-control') === 'private, no-store', 'Character Overview');
    },
    async chapter() {
      const query = new URLSearchParams({
        kind: 'publication',
        revisionId: chapter.publication,
        language: chapter.language,
      });
      const { value } = await call(
        '/v1/hostedCatalogues/' + chapter.catalogue + '/occurrences/' + chapter.occurrence + '/body?' + query,
      );
      const target = value.occurrence.target;
      requireResult(
        value.selectedLanguage === chapter.language &&
          target.postId === chapter.post &&
          target.revisionId === chapter.revision &&
          target.sha256 === chapter.sha256 &&
          value.document.sha256 === chapter.sha256 &&
          digest(Buffer.from(value.document.canonicalBytes, 'base64')) === chapter.sha256,
        'chapter',
      );
    },
    openBook,
    async search(i, mark) {
      const next = await openBook(i);
      mark('first');
      await next(() => mark('second'));
    },
    async vote(i, mark) {
      const actor = accounts[i];
      const acknowledge = votes.dispatch(i);
      const { value } = await call(postPath + '/reaction', {
        method: 'PUT',
        actor,
        key: productCommandKey(blockId, 'vote', i),
        body: { kind: 'upvote' },
      });
      requireResult(value.kind === 'upvote', 'choice');
      acknowledge();
      mark('ack');
      const { value: confirmed, headers } = await call(postPath, { actor });
      requireResult(
        headers.get('cache-control') === 'private, no-store' &&
          matchesPost(confirmed.post, posts[0], thread) &&
          confirmed.post.viewerReaction === 'upvote',
        'private choice',
      );
    },
    async reply(i, mark) {
      const key = productCommandKey(blockId, 'reply', i);
      const body = normalizeDocument({
        version: documentVersion,
        profile: 'text',
        doc: {
          type: 'doc',
          content: [
            { type: 'paragraph', attrs: { id: key }, content: [{ type: 'text', text: 'Product visit ' + key }] },
          ],
        },
      });
      const write = () =>
        call('/v1/threads/' + thread + '/posts', {
          method: 'POST',
          actor: accounts[i],
          key,
          status: 201,
          body: { body, licence: 'CC0-1.0' },
        });
      const { value: receipt } = await write();
      const { post } = receipt;
      requireResult(
        uuid(post.id) &&
          uuid(post.revisionId) &&
          post.threadId === thread &&
          post.sha256 === digest(serializeDocument(body)),
        'reply',
      );
      mark('ack');
      const path = '/v1/posts/' + post.id;
      requireResult(matchesPost((await call(path, { actor: accounts[i] })).value.post, post, thread), 'writer');
      mark('writer');
      // Sample the other reader independently. Never retry a failed permission or infrastructure proof.
      const reader = await call(path, { actor: accounts[i + 1] });
      requireResult(matchesPost(reader.value.post, post, thread), 'reader');
      mark('reader');
      requireResult(isDeepStrictEqual((await write()).value, receipt), 'reply replay');
    },
    async create(i, mark) {
      const key = productCommandKey(blockId, 'create', i);
      const write = () =>
        call('/v1/subjects', {
          method: 'POST',
          actor: accounts[i],
          status: 201,
          key,
          body: { type: 'schema:Book', labels: { en: key } },
        });
      const trace = { keySha256: digest(key), startedAtMs: Date.now() };
      evidence.bookWrite = trace;
      const { value: receipt, headers } = await write();
      const { subject } = receipt;
      requireResult(
        uuid(subject.id) &&
          subject.type === 'schema:Book' &&
          subject.labels.en === key &&
          subject.revision === 1 &&
          headers.get('location') === '/v1/subjects/' + subject.id,
        'birth',
      );
      mark('ack');
      trace.acknowledgedAtMs = Date.now();
      trace.subjectSha256 = digest(subject.id);
      const { value } = await call('/v1/subjects/' + subject.id, { actor: accounts[i] });
      requireResult(value.subject.id === subject.id && value.subject.labels.en === key, 'writer');
      mark('writer');
      const replay = await write();
      requireResult(
        isDeepStrictEqual(replay.value, receipt) && replay.headers.get('location') === headers.get('location'),
        'birth replay',
      );
    },
  };
}

export async function prepareBlock(origin, fixture, rate) {
  requireResult(
    /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) && new URL(origin).origin === origin,
    'Use a local isolated Kernel',
  );
  requireResult(Number.isSafeInteger(rate) && rate >= 1 && rate <= 1000, 'Invalid offer');
  validate(fixture);
  const { characterOverviews } = await import('./character-journey.mjs');
  const overviews = characterOverviews(fixture.wiki);
  const evidence = { bookWrite: null, wikiVisits: [] };
  const visits = actions(origin, fixture, overviews, evidence);
  return { openBook: visits.openBook, run: () => executeBlock(rate, visits, evidence, overviews) };
}

export async function runProductBlock(origin, fixture, rate) {
  return (await prepareBlock(origin, fixture, rate)).run();
}

async function executeBlock(rate, visits, evidence, overviews) {
  const stages = [];
  const plan = productArrivals().map(({ name, ordinal }, index) => {
    const marks = {};
    stages.push(marks);
    if (name === 'wiki')
      evidence.wikiVisits[ordinal] = { index, scope: overviews[ordinal % overviews.length].name, children: null };
    return {
      name,
      dueMs: (1000 * index) / rate,
      budgetMs: 5000,
      async run() {
        const start = performance.now();
        try {
          await visits[name](ordinal, (step) => {
            marks[step] = performance.now() - start;
          });
        } catch (error) {
          // Never include a path, cursor, response or bearer in the report.
          if (error?.name === 'TimeoutError') throw new OutcomeError('timeout');
          throw error instanceof OutcomeError ? error : new Error('invalid or unavailable');
        }
      },
    };
  });
  const rows = await replayJourneys(plan, 1000 / rate, 32);
  const wikiViews = scoreJourneys(
    evidence.wikiVisits.map(({ index, scope }) => ({ ...rows[index], name: scope, budgetMs: wikiBudgetMs })),
  );
  const occupancy = clientOccupancy(rows, (1000 * plan.length) / rate);
  return { rate, ...scoreProductBlock(rows, stages), occupancy, rows, stages, wikiViews, ...evidence };
}

// A failed continuation loses the complete journey while preserving a verified first page.
export function scoreProductBlock(rows, stages) {
  const milestones = rows
    .map((row, index) => {
      const [step, budgetMs] =
        {
          forum: [null, 150],
          wiki: [null, wikiBudgetMs],
          chapter: [null, 300],
          search: ['first', 250],
          reply: ['ack', 300],
        }[row.name] ?? [];
      if (!budgetMs) return null;
      if (!step || row.dispatchedMs === null) return { ...row, budgetMs };
      if (stages[index][step] === undefined) return { ...row, budgetMs, error: 'missing milestone' };
      return { ...row, budgetMs, completedMs: row.dispatchedMs + stages[index][step], error: undefined };
    })
    .filter(Boolean);
  const complete = scoreJourneys(rows);
  const plan = productArrivals().map(({ name }) => name);
  const required = offeredByOperation(plan, plan.length);
  const incomplete = Object.keys(required).filter((name) =>
    complete[name]?.offered !== required[name] || complete[name].timely !== required[name],
  );
  const ordered = rows.length === plan.length && rows.every((row, index) => row.name === plan[index]);
  return { required, ordered, incomplete, complete, milestones: scoreJourneys(milestones) };
}

// This extra reader is outside the 100 originals. Never persist its cursor or retry its page.
export async function readAcrossPublication(openBook, runAndObserve) {
  const started = performance.now();
  const evidence = {};
  const failure = (error) => (error instanceof OutcomeError ? error.message : 'invalid or unavailable');
  let next;
  try {
    next = await openBook(0);
    evidence.firstMs = performance.now() - started;
  } catch (error) {
    evidence.firstError = failure(error);
  }
  // Even a failed first page must leave all the offered originals in the denominator.
  const publication = await runAndObserve();
  const published =
    publication.receipt === 'verified' &&
    publication.publishers?.discovery?.state === 'confirmed' &&
    publication.publicReads?.discovery?.result === 'visible';
  if (next) {
    const resume = performance.now();
    evidence.heldMs = resume - started - evidence.firstMs;
    try {
      await next(() => {
        evidence.secondMs = performance.now() - resume;
      });
      evidence.throughDetailMs = performance.now() - resume;
    } catch (error) {
      if (evidence.secondMs === undefined) evidence.nextError = failure(error);
      else evidence.detailError = failure(error);
    }
  }
  return {
    publication,
    searchWindow: {
      ...evidence,
      publishedBetweenPages: !!next && published,
      complete: published && evidence.secondMs !== undefined && evidence.throughDetailMs !== undefined,
    },
  };
}

async function main(args) {
  const file = process.env.PRODUCT_FIXTURE;
  let fixture;
  try {
    const info = statSync(file);
    if (!info.isFile() || (info.mode & 0o077) !== 0) throw new Error();
    fixture = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new OutcomeError('Use a readable private PRODUCT_FIXTURE');
  }
  const origin = process.env.KERNEL_URL;
  const rate = Number(process.env.PRODUCT_RATE ?? 20);
  const incomplete = (report) => !report.ordered || report.incomplete.length > 0;
  if (!args.length) {
    const result = await runProductBlock(origin, fixture, rate);
    console.log(JSON.stringify(result));
    if (incomplete(result)) process.exitCode = 1;
    return;
  }
  requireResult(args.length === 3 && args[0] === '--search-window', 'Use --search-window before.json new-report.json');
  const { preparePublicationAudit } = await import('./product-publication.mjs');
  const block = await prepareBlock(origin, fixture, rate);
  const observe = await preparePublicationAudit(args[1], origin, fixture, productCommandKey);
  // Refuse to replace an existing block or start its writes without a report destination.
  const fd = openSync(args[2], 'wx', 0o600);
  try {
    const evidence = await readAcrossPublication(block.openBook, async () => {
      const result = await block.run();
      const report = JSON.stringify(result) + '\n';
      writeFileSync(fd, report);
      if (incomplete(result)) process.exitCode = 1;
      return observe(report);
    });
    console.log(JSON.stringify(evidence));
    if (!evidence.publication.complete || !evidence.searchWindow.complete) process.exitCode = 1;
  } finally {
    closeSync(fd);
  }
}

if (import.meta.main) {
  await main(process.argv.slice(2)).catch((error) => {
    console.error(
      error instanceof OutcomeError
        ? error.message
        : 'Product diagnostic unavailable. Check the private inputs and report destination.',
    );
    process.exitCode = 1;
  });
}
