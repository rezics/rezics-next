import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkChanges, rezicsAgent } from '../src/agent/index.ts';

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
    links: { links: [incoming], next: null, arrivalCheckpoint: 'a_seen', freshness: fresh, partial: false },
    works: { relations: [forward], next: null, freshness: fresh },
    credits: { relations: [translation], next: null as string | null, freshness: fresh },
  };
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['changes'],
    accountId,
    token: 'test-only',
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
        expect(query.get('arrivals')).toBe('a_enrolled');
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

test('the exact saved Work stays unchanged while its Edition arrives and a later credit window proves a match', async () => {
  const { read, requests, replies } = fixture();
  const baseline = await read();
  expect(baseline).toMatchObject({ coverage: 'arrivals', state: 'baseline', end: true, items: [] });
  replies.credits = { relations: [], next: 'credit_page', freshness: fresh };
  const pending = await read(baseline.checkpoint);
  expect(pending).toMatchObject({ state: 'changed', end: false, items: [] });
  expect(pending.checkpoint).not.toBe(baseline.checkpoint);
  replies.credits = { relations: [translation], next: null, freshness: fresh };
  const observed = await read(pending.checkpoint);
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
  expect(requests.filter((url) => url.searchParams.has('cursor')).map((url) => url.searchParams.get('cursor'))).toEqual([
    'credit_page',
  ]);
  expect(requests).toHaveLength(3 + 7 + 7);
  replies.links.links = [];
  await expect(read(pending.checkpoint)).rejects.toThrow('last completed receiver position');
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
