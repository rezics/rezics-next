import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { accessCommandAuthorization, type AccountActor } from '../../src/request/access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { deadlineFor } from '../../src/request/deadline.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { itemFacts } from '../../src/semantic/item.ts';
import { readLinkDate, readLinkDates } from '../../src/semantic/link-date.ts';
import readDateHead from '../../src/semantic/link-date-head.sql';
import readDatePoints from '../../src/semantic/link-date-points.sql';
import { linkProjection, listSubjectLinks } from '../../src/semantic/links.ts';
import { moderateStatement, moderateSubject } from '../../src/semantic/moderation.ts';
import { createSubject, writeFacts } from '../../src/semantic/subject.ts';
import readSummaries from '../../src/semantic/summaries-read.sql';
import readRequestedSummaries from '../../src/semantic/summaries-requested-language.sql';
import { createRealAccess } from './real-access.ts';
import {
  checkGrowth,
  GROWTH_UNCERTAINTY,
  measure,
  openGrowthDatabase,
  settle,
  type GrowthDatabase,
} from '../support/growth.ts';
import { classifySeries } from '../support/growth-model.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { unrelatedSemanticPopulation } from './planner-fixtures.ts';
import { seedSubjectBirths } from './support/seed-subject-births.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 4 });
const readerId = newId(32000);
const actions = ['subject:read', 'subject:create', 'moderation:hide'];
const access = await createRealAccess(admin, { reader: readerId }, actions);
const fixtureAccess = access.access({
  actions: new Map(actions.map((action) => [action, { anonymous: action === 'subject:read' }])),
});
const globalResource = { route: 0, id: GLOBAL_CONTEXT };
let actor: AccountActor;
const authorize = (action: string) =>
  accessCommandAuthorization(
    fixtureAccess,
    actor,
    action,
    globalResource,
    { pool: db.pool, deadline: deadlineFor(30_000) },
    () => new Error(`Fixture denied ${action}`),
  );
const kernel = createKernel({
  pool,
  receiptKeys: testReceiptKeys(),
  access: access.access,
  writeRate: access.writeRate,
  tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(96)]]) },
  routeKey: new Uint8Array(32).fill(97),
  requestDeadlineMs: 30_000,
});
const projection = linkProjection(pool);
const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(96)]]) };
const contentCredit = {
  rightsHolder: 'Cover Artist',
  via: { name: 'Catalogue', url: 'https://catalogue.example.test/42' },
  license: 'LicenseRef-unknown',
  obligations: [],
};
const provenance = {
  source: 'catalogue',
  external_id: '42',
  record_revision: '1',
  digest: 'b'.repeat(64),
  converter_revision: '1',
  field_group: 'cover',
  references: [
    {
      parts: [
        { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://catalogue.example.test/42' } },
      ],
    },
  ],
};
const value = (property: string, content: unknown) => ({
  property: { id: property },
  value: { type: 'value', content },
  rank: 'preferred',
});
const date = (time: string, precision: number) =>
  value('schema:datePublished', { time, precision, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' });

let db: GrowthDatabase;
let coverId: string;
let book: Awaited<ReturnType<typeof create>>;
let unreadableBook: Awaited<ReturnType<typeof create>>;
let instance: Awaited<ReturnType<typeof create>>;
let unreadableInstance: Awaited<ReturnType<typeof create>>;
let unreadableForward: Awaited<ReturnType<typeof create>>;
let pageTarget: Awaited<ReturnType<typeof create>>;
let pageSources: string[];

async function create(
  type: string,
  route: number,
  label: string,
  statements: Record<string, unknown[]> = {},
): Promise<Awaited<ReturnType<typeof createSubject>>['subject']> {
  const id = newId(route);
  const result = await createSubject(db.pool, {
    actor,
    target: { route, id },
    idempotencyKey: randomUUID(),
    digest: createHash('sha256').update(id).digest(),
    item: {
      type,
      labels: { en: label, ja: `日本語 ${label}` },
      statements,
    },
    release: { digest: bundledDigest, release: bundledRelease },
    authorization: await authorize('subject:create'),
  });
  return result.subject;
}

async function createCover(route: number): Promise<string> {
  const media = newId(route);
  await admin.query(
    `INSERT INTO content.media (route,media_id,container_id,uploader_id,reservation_request_id,purpose,media_type,byte_count,actual_byte_count,sha256,state,key,transaction_id,source_url,credit,provenance,width,height,thumbhash,average_color,crop,focal_x,focal_y)
     VALUES ($1,$2,$3,$4,$2::uuid::text,'cover','image/jpeg',256,256,$5,'available','m/'||$2::uuid::text||'/original',$6,'https://images.example.test/cover.jpg',$7,$8,1200,1800,decode('AQID','base64'),'#5a4632',ARRAY[10,20,300,500],0.25,0.75)`,
    [route, media, newId(route), readerId, 'a'.repeat(64), newId(route), contentCredit, provenance],
  );
  for (const format of ['avif', 'webp'])
    await admin.query(
      `INSERT INTO content.media_variant (route,media_id,format,width,height,media_type,byte_count,sha256,key,transaction_id)
       VALUES ($1,$2,$3,320,533,$4,1,$5,$6,$7)`,
      [route, media, format, `image/${format}`, 'c'.repeat(64), `m/${media}/${format}-320`, newId(route)],
    );
  return media;
}

async function addCover(subject: string, route: number, type: string, label: string, media: string) {
  const revision = await admin.query(
    'SELECT recorded_transaction_id FROM semantic.revision WHERE route=$1 AND subject_id=$2 AND revision=1',
    [route, subject],
  );
  const facts = itemFacts(
    subject,
    { labels: { en: label }, statements: { 'schema:image': [value('schema:image', media)] } },
    type,
    bundledRelease,
  ).filter((fact) => fact.kind === 'statement');
  await writeFacts(admin, {
    route,
    subject_id: subject,
    transaction_id: revision.rows[0]!.recorded_transaction_id,
    facts: facts.map((fact) => ({ ...fact, release: bundledDigest })),
  });
}

async function catchUp(ids: readonly string[]) {
  const partitions = new Set(
    ids.map((id) => partitionOf(routeOf(id)!)).filter((partition): partition is number => partition !== null),
  );
  for (const partition of partitions) {
    for (let step = 0; step < 200; step++) {
      const result = await projection.run(partition);
      if (result.status !== 'busy' && result.envelopes === 0) break;
      if (step === 199) throw new Error('Semantic link projection did not catch up');
    }
  }
}

async function request(path: string) {
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      headers: {
        authorization: `Bearer ${access.bearer('reader')}`,
        'accept-language': 'ja, en;q=0.5',
      },
    }),
  );
  return { response, body: (await response.json()) as any };
}

function expectedSummary(id: string, type: string, label: string) {
  const types = [...new Set([type, ...(bundledRelease.types[type]?.bases ?? [])])];
  return {
    id,
    type,
    types,
    label: { value: `日本語 ${label}`, language: 'ja' },
    creativeWork: types.includes('schema:CreativeWork'),
    cover: {
      media: coverId,
      width: 300,
      height: 500,
      placeholder: { thumbhash: 'AQID', color: '#5a4632' },
      variants: [
        { format: 'avif', width: 320 },
        { format: 'webp', width: 320 },
      ],
      focalPoint: { x: 0.25, y: 0.75 },
      credit: contentCredit,
    },
  };
}

beforeAll(async () => {
  db = await openGrowthDatabase(databaseUrl);
  const authenticated = await fixtureAccess.authenticate(access.bearer('reader'), {
    pool: db.pool,
    deadline: deadlineFor(30_000),
  });
  if (authenticated.kind !== 'account') throw new Error('Fixture requires an authenticated reader');
  actor = authenticated;
  await access.grant(globalResource, 'reader', 'subject:create');
  await access.grant(globalResource, 'reader', 'moderation:hide');
  await bootstrapRelease(db.pool, bundledRelease);
  coverId = await createCover(32128);
  book = await create('schema:Book', 32144, 'Work', {
    'schema:datePublished': [date('+1996-00-00T00:00:00Z', 9)],
  });
  unreadableBook = await create('schema:Book', 32160, 'Unreadable work', {
    'schema:datePublished': [date('+1981-04-01T00:00:00Z', 11)],
  });
  instance = await create('bf:Instance', 32160, 'Edition', {
    'schema:exampleOfWork': [value('schema:exampleOfWork', book.id)],
    'schema:datePublished': [date('+2001-08-00T00:00:00Z', 10)],
  });
  unreadableInstance = await create('bf:Instance', 32176, 'Unreadable edition', {
    'schema:exampleOfWork': [value('schema:exampleOfWork', book.id)],
  });
  unreadableForward = await create('bf:Instance', 32192, 'Visible holder with unreadable target', {
    'schema:exampleOfWork': [value('schema:exampleOfWork', unreadableBook.id)],
  });
  pageTarget = await create('schema:Book', 32208, 'Growth target');
  for (const subject of [unreadableBook, unreadableInstance])
    await admin.query(
      "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(subject.id), subject.id],
    );
  await addCover(book.id, 32144, 'schema:Book', 'Work', coverId);
  await addCover(instance.id, 32160, 'bf:Instance', 'Edition', coverId);
  pageSources = [];
  const targetRoutes = [32320, 32336, 32352, 32368];
  for (let index = 0; index < 64; index++) {
    const source = await create('bf:Instance', targetRoutes[index % targetRoutes.length]!, `Summary ${index}`, {
      'schema:exampleOfWork': [value('schema:exampleOfWork', pageTarget.id)],
    });
    pageSources.push(source.id);
  }
  await catchUp([
    book.id,
    instance.id,
    unreadableBook.id,
    unreadableInstance.id,
    unreadableForward.id,
    ...pageSources,
    pageTarget.id,
  ]);
  for (const id of [book.id, instance.id, unreadableForward.id])
    await access.grant({ route: routeOf(id)!, id }, 'reader', 'subject:read');

  // Keep the same 2,000 unrelated Books per route. Each needs a real birth,
  // revision, label and credit. Empty Subject rows left the relation tables
  // containing only the measured page, so a scan grew with its exact prefix.
  for (const route of targetRoutes) {
    const { population } = unrelatedSemanticPopulation(`edition-background-${route}`, partitionOf(route));
    await seedSubjectBirths(
      db,
      { ...population, rows: (point) => population.rows!({ ...point, route }) },
      { from: 0, to: 2_000 },
    );
  }
});

afterAll(async () => {
  await pool.end();
  await admin.end();
  await db?.close();
});

test('inverse and forward relation pages return the shared display summary and omit unreadable subjects', async () => {
  const inverse = await request(`/v1/subjects/${book.id}/links?property=schema%3AexampleOfWork`);
  expect(inverse.response.status).toBe(200);
  expect(inverse.body).not.toHaveProperty('count');
  expect(inverse.body.links).toMatchObject([
    {
      subject: instance.id,
      property: 'schema:exampleOfWork',
      statement: instance.statements['schema:exampleOfWork']![0]!.id,
      type: 'bf:Instance',
      label: '日本語 Edition',
      date: '2001-08',
      summary: expectedSummary(instance.id, 'bf:Instance', 'Edition'),
    },
  ]);

  const forward = await request(`/v1/subjects/${instance.id}/relations?property=schema%3AexampleOfWork`);
  expect(forward.response.status).toBe(200);
  expect(forward.body).not.toHaveProperty('count');
  expect(forward.body.relations).toHaveLength(1);
  expect(forward.body.relations[0]).toMatchObject({
    target: book.id,
    type: 'schema:Book',
    label: '日本語 Work',
    date: '1996',
    summary: expectedSummary(book.id, 'schema:Book', 'Work'),
  });

  expect(inverse.body.links.some((link: any) => link.subject === unreadableInstance.id)).toBe(false);
  const unreadable = await request(`/v1/subjects/${unreadableForward.id}/relations?property=schema%3AexampleOfWork`);
  expect(unreadable.response.status).toBe(200);
  expect(unreadable.body).not.toHaveProperty('count');
  expect(unreadable.body.relations).toEqual([]);
  const authorizedIds = new Set(access.readChecks.map((check) => check.resource.id));
  expect(authorizedIds).toContain(instance.id);
  expect(authorizedIds).toContain(book.id);

  await moderateStatement(pool, {
    actor,
    subject: book.id,
    candidate: book.statements['schema:datePublished']![0]!.id,
    action: 'hide',
    body: { reason: 'Hide the publication date' },
    idempotencyKey: randomUUID(),
    digest: createHash('sha256').update('hide date').digest(),
    authorization: await authorize('moderation:hide'),
    deadline: deadlineFor(30_000),
  });
  const concealed = await request(`/v1/subjects/${instance.id}/relations?property=schema%3AexampleOfWork`);
  expect(concealed.response.status).toBe(200);
  expect(concealed.body.relations[0]).toMatchObject({ target: book.id, label: '日本語 Work' });
  expect(concealed.body.relations[0]).not.toHaveProperty('date');
});

test('a disclosed date can move an edition into page one from outside the requested range', async () => {
  const work = await create('schema:Book', 32144, 'Two editions');
  const property = 'schema:exampleOfWork';
  const published = 'schema:datePublished';
  const edition = (route: number, year: number) =>
    create('bf:Instance', route, String(year), {
      [property]: [value(property, work.id)],
      [published]: [date('+' + year + '-00-00T00:00:00Z', 9)],
    });
  const early = await edition(32160, 2000);
  const later = await edition(32176, 2010);
  const ids = [early.id, later.id, work.id];
  for (const id of ids) await access.grant({ route: routeOf(id)!, id }, 'reader', 'subject:read');
  const membership = async () => {
    const result = await admin.query(
      `SELECT source_revision, source_security_revision, present, statement_id
       FROM semantic.inbound_link WHERE route=$1 AND subject_id=$2 AND property=$3 AND source_subject_id=$4`,
      [routeOf(work.id), work.id, property, early.id],
    );
    return result.rows;
  };
  const first = async (subject: string) => {
    await catchUp(ids);
    const page = await request('/v1/subjects/' + work.id + '/links?property=schema%3AexampleOfWork&limit=1');
    expect(page.response.status).toBe(200);
    expect(page.body.links.map((row: { subject: string }) => row.subject)).toEqual([subject]);
  };
  await first(early.id);
  const original = await membership();
  expect(original).toMatchObject([{ present: true }]);
  for (const action of ['hide', 'restore'] as const) {
    await moderateStatement(pool, {
      actor,
      subject: early.id,
      candidate: early.statements[published]![0]!.id,
      action,
      body: { reason: 'Review the date only' },
      idempotencyKey: randomUUID(),
      digest: createHash('sha256').update(action + early.id).digest(),
      authorization: await authorize('moderation:hide'),
      deadline: deadlineFor(30_000),
    });
    await first(action === 'hide' ? later.id : early.id);
    expect(await membership()).toEqual(original);
  }

  // Moderating the early date expanded its slot. Its restored winner must
  // survive alongside the later native assertion and the Work's empty slot.
  const missing = newId(32144);
  const mixed = [later.id, early.id, work.id, early.id, missing, later.id];
  const observer = observeSql(db.pool);
  const dates = await readLinkDates(db.pool, mixed).finally(() => observer.close());
  const points = observer.records.filter(({ statement }) => statement === readDatePoints['~standard'].query.text);
  expect(points).toHaveLength(1);
  const exceptions = observer.records
    .filter(({ statement }) => statement === readDateHead['~standard'].query.text)
    .map(({ parameters }) => parameters[readDateHead.params.indexOf('subject_id')]);
  expect(exceptions).toEqual([early.id, missing]);
  expect(dates.size).toBe(4);
  for (const id of dates.keys()) expect(dates.get(id)).toEqual(await readLinkDate(db.pool, id));
  expect(dates.get(work.id)).toMatchObject({ date: '1', version: '0', revision: 1 });
  expect(dates.get(missing)).toEqual({ date: '1', version: '-1', revision: 0, type: '' });
});

test('software history keeps same-name releases distinct and drops withdrawn evidence', async () => {
  const app = await create('schema:SoftwareApplication', 32416, 'Fieldnotes');
  const member = 'rezics:releaseOfSoftware';
  const type = 'rezics:SoftwareRelease';
  const version = 'schema:softwareVersion';
  const published = await create(type, 32432, 'Winter Notes', {
    [member]: [value(member, app.id)],
    [version]: [value(version, '2.4.0')],
    'schema:datePublished': [date('+2026-11-00T00:00:00Z', 10)],
  });
  const preview = await create(type, 32448, 'Winter Notes', {
    [member]: [value(member, app.id)],
    [version]: [value(version, '2.5.0-preview.1')],
  });
  const ids = [app.id, published.id, preview.id];
  for (const id of ids) await access.grant({ route: routeOf(id)!, id }, 'reader', 'subject:read');
  await catchUp(ids);

  async function history(limit: number, typed = true) {
    const query = new URLSearchParams({ property: member, limit: String(limit) });
    if (typed) query.set('type', type);
    const { response, body } = await request(`/v1/subjects/${app.id}/links?${query}`);
    expect(response.status).toBe(200);
    expect(body.freshness.caught_up).toBe(true);
    return body.links as { subject: string; softwareRelease?: unknown }[];
  }
  const rows = await history(12);
  expect(rows).toHaveLength(2);
  expect(rows.find((row) => row.subject === published.id)?.softwareRelease).toEqual({
    definitions: bundledDigest,
    version: '2.4.0',
    date: '2026-11',
  });
  expect(rows.find((row) => row.subject === preview.id)?.softwareRelease).toEqual({
    definitions: bundledDigest,
    version: '2.5.0-preview.1',
  });
  for (const ordinary of [await history(13), await history(12, false)]) {
    expect(ordinary.map((row) => row.subject).sort()).toEqual([published.id, preview.id].sort());
    for (const row of ordinary) expect(row).not.toHaveProperty('softwareRelease');
  }

  const hide = async (subject: string) => ({
    actor,
    subject,
    action: 'hide' as const,
    body: { reason: 'Withdraw software release evidence' },
    idempotencyKey: randomUUID(),
    digest: createHash('sha256').update(subject).digest(),
    authorization: await authorize('moderation:hide'),
    deadline: deadlineFor(30_000),
  });
  await moderateStatement(pool, { ...(await hide(published.id)), candidate: published.statements[version]![0]!.id });
  await moderateSubject(pool, await hide(preview.id));
  await catchUp(ids);
  const remaining = await history(12);
  expect(remaining.map((row) => row.subject)).toEqual([published.id]);
  expect(remaining[0]!.softwareRelease).toEqual({ definitions: bundledDigest, date: '2026-11' });
});

test('visitors open a work, compare its editions and keep the same evidence on a wider page', async () => {
  const publicReader = createKernel({
    pool: db.pool,
    receiptKeys: testReceiptKeys(),
    routeKey: new Uint8Array(32).fill(97),
    tokens: ring,
  });
  const observer = observeSql(db.pool);
  const path = `/v1/subjects/${pageTarget.id}`;
  async function open(suffix: string) {
    const response = await publicReader.handle(
      new Request(`https://kernel.test${path}${suffix}`, { headers: { 'accept-language': 'en' } }),
    );
    const body = (await response.json()) as Record<string, any>;
    expect(response.status, JSON.stringify(body)).toBe(200);
    return body;
  }
  const offered = 12;
  const order = new Map<number, string[]>();
  try {
    for (const limit of [4, 16, 20, 21, 64]) {
      const samples: number[][] = [];
      let started = 0;
      try {
        while (started < offered) {
          started++;
          const offset = observer.records.length;
          const start = performance.now();
          const direct = await open('');
          const opened = performance.now();
          const first = observer.records.length;
          const page = await open(`/links?property=schema%3AexampleOfWork&limit=${limit}`);
          const end = performance.now();
          expect(direct.subject.id).toBe(pageTarget.id);
          const ids = page.links.map(({ subject }: { subject: string }) => subject) as string[];
          expect(new Set(ids).size).toBe(limit);
          expect(ids.every((id) => pageSources.includes(id))).toBe(true);
          for (const [count, prefix] of order) expect(ids.slice(0, count)).toEqual(prefix);
          order.set(limit, ids);
          if (limit <= 20) {
            expect(page.workReleaseCards.state).toBe('available');
            expect(page.workReleaseCards.cards.map((card: any) => card.subject)).toEqual(ids);
            for (const [index, card] of page.workReleaseCards.cards.entries()) {
              expect(card.membership).toEqual(page.links[index].assertion);
              expect(card.summary).toEqual(page.links[index].summary);
              expect(card.fields['schema:inLanguage']).toEqual({ state: 'missing' });
              expect(card.fields['wdt:P437']).toEqual({ state: 'missing' });
            }
          } else expect(page.workReleaseCards).toEqual({ state: 'unavailable' });
          samples.push([opened - start, first - offset, end - opened, observer.records.length - first]);
        }
      } finally {
        console.info(
          'character-editions',
          JSON.stringify({
            limit,
            offered,
            started,
            failed: started - samples.length,
            unissued: offered - started,
            samples,
          }),
        );
      }
    }
  } finally {
    await observer.close();
  }
}, 60_000);

const bounds = { rows: 'linear', blocks: 'linear', statements: 'constant' } as const;

async function relationPage(scale: number, withCards: boolean) {
  const observer = observeSql(db.pool);
  try {
    const page = await listSubjectLinks(db.pool, ring, {
      routeKey: new Uint8Array(32).fill(97),
      subject: pageTarget.id,
      property: withCards ? 'schema:exampleOfWork' : null,
      limit: scale,
      includeLabels: true,
      release: bundledRelease,
      authorize: async () => true,
      authorizeSummary: async () => true,
      seen: [],
      caughtUp: true,
    });
    expect(page.links).toHaveLength(scale);
    for (const row of page.links) {
      expect(row.property).toBe('schema:exampleOfWork');
      expect(row.summary?.id).toBe(row.subject);
      expect(pageSources).toContain(row.subject);
    }
    if (withCards) {
      expect(page.workReleaseCards?.state).toBe(scale <= 20 ? 'available' : 'unavailable');
      if (page.workReleaseCards?.state === 'available')
        expect(page.workReleaseCards.cards.map((card) => card.subject)).toEqual(page.links.map((row) => row.subject));
    } else expect(page.workReleaseCards).toBeUndefined();
    expect(
      observer.records.filter(
        ({ statement }) =>
          statement === readSummaries['~standard'].query.text ||
          statement === readRequestedSummaries['~standard'].query.text,
      ),
    ).toHaveLength(1);
  } finally {
    await observer.close();
  }
}

// The unfiltered list returns the same edition holders and their labels at
// every width. The comparison route adds fields only for limits through 20.
for (const { name, withCards, scales } of [
  { name: "a relation page's summaries are bounded by partitions touched", withCards: false, scales: [4, 16, 64] },
  { name: 'available edition comparisons use one batch across holder homes', withCards: true, scales: [1, 4, 16] },
] as const) {
  test(name, async () => {
    const report = await checkGrowth(db, {
      name,
      scales,
      warmups: 1,
      repetitions: 1,
      bounds,
      grow: async () => {},
      operation: async (_database, scale) => relationPage(scale, withCards),
    });
    console.info(
      'character-comparison',
      JSON.stringify({
        name,
        samples: report.samples.map(({ scale, cost: { rows, blocks, statements } }) => ({
          scale,
          rows,
          blocks,
          statements,
        })),
        outcomes: Object.fromEntries(
          (['rows', 'blocks', 'statements'] as const).map((metric) => [metric, report.verdicts[metric].outcome]),
        ),
      }),
    );
    expect(report.samples.map((sample) => sample.scale)).toEqual([...scales]);
    expect(new Set(pageSources.map((id) => partitionOf(routeOf(id)!))).size).toBe(4);
  });
}

test('retain the mixed 4/16/64 response costs and both sides of the card boundary', async () => {
  const samples: { scale: number; rows: number; blocks: number; statements: number }[] = [];
  for (const scale of [4, 16, 20, 21, 64]) {
    await settle(db, { analyze: true });
    await relationPage(scale, true);
    const {
      cost: { rows, blocks, statements },
    } = await measure(db, () => relationPage(scale, true));
    samples.push({ scale, rows, blocks, statements });
  }
  const mixed = samples.filter(({ scale }) => [4, 16, 64].includes(scale));
  const outcomes = Object.fromEntries(
    (['rows', 'blocks', 'statements'] as const).map((metric) => {
      const { absolute, relative } = GROWTH_UNCERTAINTY[metric];
      const points = mixed.map((row) => ({
        scale: row.scale,
        repetitions: [row[metric]],
        uncertainty: Math.max(absolute, relative * row[metric]),
      }));
      return [metric, classifySeries(points, bounds[metric]).outcome];
    }),
  );
  console.info('character-comparison', JSON.stringify({ name: 'mixed 4/16/64', samples, outcomes }));
  expect(outcomes.statements).toBe('compatible');
  expect(samples[2]!.statements).toBe(samples[0]!.statements);
  expect(samples[3]!.statements).toBe(samples[4]!.statements);
});
