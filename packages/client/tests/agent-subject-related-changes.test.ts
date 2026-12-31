import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkChanges, rezicsAgent } from '../src/agent/index.ts';
import { agentToken } from './agent-token.ts';

const uuid = () => crypto.randomUUID();
const accountId = uuid();
const work = uuid();
const edition = uuid();
const translator = uuid();
const release = 'sha256:' + 'a'.repeat(64);
const scope = { kind: 'related_books', relation: 'translations', subjectId: work, resourceLanguage: 'fr' } as const;
const property = 'schema:exampleOfWork';
const summary = (id: string, type: string) => ({ id, type, types: [type] });
const target = summary(work, 'schema:Book');
const holder = summary(edition, 'bf:Instance');
const fresh = { consistency: 'eventual', target_seconds: 10, caught_up: true };

function claim(property: string, content: string, data_type = 'wikibase-item') {
  return {
    id: uuid(),
    property: { id: property, data_type },
    value: { type: 'value', content },
    rank: 'normal',
    qualifiers: [],
    references: [],
    rezics: { release, revision: 1 },
  };
}
const link = claim(property, work);
const credit = claim('schema:translator', translator);
const french = claim('schema:inLanguage', 'fr', 'string');
const incoming = {
  subject: edition,
  property,
  statement: link.id,
  assertion: link,
  type: holder.type,
  summary: { ...holder, label: { value: 'French label', language: 'fr' } },
};
const forward = { statement: link, target: work, summary: target, external: null };
const translation = {
  statement: credit,
  target: translator,
  summary: summary(translator, 'schema:Person'),
  related: {} as Record<string, ReturnType<typeof summary> & { redirect: string }>,
  external: null,
};
function item(identity: typeof target, statements: Record<string, unknown[]> = {}) {
  return {
    subject: {
      ...identity,
      revision: 3,
      context: PAGE_GLOBAL_CONTEXT,
      release,
      statements,
      labels: {},
      resolution: {},
      relationCounts: {},
    },
  };
}

function fixture() {
  const requests: URL[] = [];
  const replies = {
    edition: item(holder, { [property]: [link], 'schema:inLanguage': [french] }),
    links: {
      links: [incoming],
      next: null,
      arrivalCheckpoint: 'a_seen',
      arrivalReplay: 'p_first',
      freshness: fresh,
      partial: false,
    },
    works: { relations: [forward], next: null, freshness: fresh },
    credits: { relations: [translation], next: null as string | null, freshness: fresh },
  };
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['changes'],
    accountId,
    token: agentToken(accountId),
    fetch: (async (input, init) => {
      const url = new URL(new Request(input, init).url);
      requests.push(url);
      const query = url.searchParams;
      if (url.pathname.endsWith('/' + work)) return Response.json(item(target));
      if (url.pathname.endsWith('/' + edition)) return Response.json(replies.edition);
      if (url.pathname.endsWith('/' + work + '/links')) {
        expect(query.get('property')).toBe(property);
        expect(query.get('limit')).toBe('1');
        expect(query.has('cursor')).toBe(false);
        if (query.get('arrivals') === 'start')
          return Response.json({ links: [], next: null, arrivalCheckpoint: 'a_enrolled', freshness: fresh });
        return Response.json(replies.links);
      }
      expect(url.pathname.endsWith('/' + edition + '/relations')).toBe(true);
      if (query.get('property') === property) {
        expect(query.has('filter')).toBe(false);
        expect(query.get('limit')).toBe('2');
        return Response.json(replies.works);
      }
      expect(query.get('property')).toBe('schema:translator');
      return Response.json(replies.credits);
    }) as typeof globalThis.fetch,
  });
  return {
    requests,
    replies,
    read: (checkpoint?: string) => checkChanges(agent, { scope, ...(checkpoint && { checkpoint }) }),
  };
}

test('sparse translator pages renew the same receiver range until a direct credit qualifies', async () => {
  const { read, requests, replies } = fixture();
  const baseline = await read();
  expect(baseline).toMatchObject({ coverage: 'arrivals', state: 'baseline', end: true, items: [] });
  replies.credits = { relations: [], next: 'credit_page', freshness: fresh };
  const pending = await read(baseline.checkpoint);
  expect(pending).toMatchObject({ state: 'changed', end: false, items: [] });
  expect(pending.checkpoint).not.toBe(baseline.checkpoint);
  replies.links.arrivalReplay = 'p_renewed';
  replies.credits.next = 'later_credits';
  const later = await read(pending.checkpoint);
  expect(later).toMatchObject({ state: 'changed', end: false, items: [] });
  const original = uuid();
  const redirected = {
    ...translation,
    statement: claim('schema:translator', original),
    target: original,
    related: { [original]: { ...translation.summary, redirect: translator } },
  };
  replies.credits = { relations: [redirected, translation], next: null, freshness: fresh };
  const observed = await read(later.checkpoint);
  expect(observed).toMatchObject({
    state: 'changed',
    coverage: 'arrivals',
    end: true,
    items: [
      {
        subjectId: edition,
        statementId: link.id,
        evidence: {
          target: work,
          link: { revision: 1, statementId: link.id, property },
          resourceLanguage: { code: 'fr', fact: { statementId: french.id } },
          translator: { target: translator, fact: { statementId: credit.id } },
          citations: 'unverified',
        },
      },
    ],
  });
  const parameters = (key: string) => requests.flatMap((url) => url.searchParams.getAll(key));
  expect(parameters('cursor')).toEqual(['credit_page', 'later_credits']);
  expect(parameters('arrivals')).toEqual(['start', 'a_enrolled', 'p_first', 'p_renewed']);
  expect(requests).toHaveLength(3 + 3 * 7);
  replies.credits.relations = [{ ...redirected, related: {} }, translation];
  await expect(read(later.checkpoint)).rejects.toThrow('same checkpoint');
  replies.links.links = [];
  await expect(read(later.checkpoint)).rejects.toThrow('last completed receiver position');
});

test('an authored Book needs the exact credit between holder reads, even beyond the author preview', async () => {
  const author = summary(uuid(), 'schema:Person');
  const book = summary(uuid(), 'schema:Book');
  const selection = { ...scope, relation: 'authored' as const, subjectId: author.id };
  const authors = Array.from({ length: 12 }, () => claim('schema:author', uuid()));
  const subject = item(book, { 'schema:author': authors, 'schema:inLanguage': [french] });
  const assertion = claim('schema:author', author.id);
  const authored = {
    subject: book.id,
    type: book.type,
    property: 'schema:author',
    statement: assertion.id,
    assertion,
    summary: book,
  };
  const reads: string[] = [];
  let removed = true;
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['changes'],
    accountId,
    token: agentToken(accountId),
    fetch: (async (input, init) => {
      const url = new URL(new Request(input, init).url);
      if (url.pathname.endsWith('/' + author.id)) return Response.json(item(author));
      if (url.pathname.endsWith('/' + book.id)) {
        reads.push('book');
        return Response.json(subject);
      }
      expect(url.pathname.endsWith('/' + author.id + '/links')).toBe(true);
      expect(url.searchParams.get('property')).toBe('schema:author');
      const from = url.searchParams.get('arrivals')!;
      reads.push(from);
      if (from === 'start')
        return Response.json({ links: [], next: null, arrivalCheckpoint: 'a_saved', freshness: fresh });
      return Response.json({
        links: from === 'p_review' && removed ? [] : [authored],
        next: null,
        arrivalCheckpoint: 'a_installed',
        arrivalReplay: from === 'p_review' ? 'p_renewed' : 'p_review',
        freshness: fresh,
      });
    }) as typeof globalThis.fetch,
  });
  const { checkpoint } = await checkChanges(agent, { scope: selection });
  // The initial inverse read preceded the language edit that also withdrew this author.
  await expect(checkChanges(agent, { scope: selection, checkpoint })).rejects.toThrow('same checkpoint');
  expect(reads).toEqual(['start', 'a_saved', 'book', 'p_review']);
  reads.length = 0;
  removed = false;
  const current = await checkChanges(agent, { scope: selection, checkpoint });
  expect(reads).toEqual(['a_saved', 'book', 'p_review', 'book']);
  expect(current.items).toMatchObject([
    { subjectId: book.id, statementId: assertion.id, evidence: { target: author.id, resourceLanguage: { code: 'fr' } } },
  ]);
});

test('a label, deprecated credit or an unproved sole Work never establishes a translation', async () => {
  const { read, replies } = fixture();
  const { checkpoint } = await read();
  replies.edition = item(holder, { [property]: [link] });
  expect((await read(checkpoint)).items).toEqual([]);
  replies.edition = item(holder, { [property]: [link], 'schema:inLanguage': [french] });
  replies.credits.relations = [{ ...translation, statement: { ...credit, rank: 'deprecated' } }];
  expect((await read(checkpoint)).items).toEqual([]);
  replies.credits.relations = [translation];
  replies.works.relations = [forward, { ...forward, statement: claim(property, uuid()) }];
  await expect(read(checkpoint)).rejects.toThrow('same checkpoint');
  replies.works.relations = [forward];
  replies.links.partial = true;
  await expect(read(checkpoint)).rejects.toThrow('same checkpoint');
  replies.links.partial = false;
  replies.credits.freshness = { ...fresh, caught_up: false };
  await expect(read(checkpoint)).rejects.toThrow('same checkpoint');
  replies.credits.freshness = fresh;
  expect((await read(checkpoint)).items).toHaveLength(1);
});
