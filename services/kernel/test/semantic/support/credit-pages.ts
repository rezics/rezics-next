import { expect } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { createSubject } from '../../../src/semantic/subject.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import type { Statement } from '../../../src/semantic/item.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { inverseHolders } from './inverse-holders.ts';
import { seedSubjectBirths } from './seed-subject-births.ts';
import { newId } from '../../../src/route/route.ts';
import { createRealAccess, subjectIdentityEditor } from '../real-access.ts';
import { checkGrowth, openGrowthDatabase, type GrowthDatabase } from '../../support/growth.ts';
import {
  captureUnforcedIndexes,
  logGrowthSeeding,
  seedSemanticPopulation,
  unrelatedSemanticPopulation,
} from '../planner-fixtures.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(84)]]) };

export async function creditFixture() {
  const route = 15000;
  const anchor = newId(route);
  const role = newId(route);
  const arc = newId(route);
  const holder = newId(route + 16);
  const db = await openGrowthDatabase(url);
  try {
    const digest = await bootstrapRelease(db.pool, bundledRelease);
    const editor = await createRealAccess(db.admin, { editor: newId(route) }, ['subject:create']);
    await editor.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'subject:create');
    const create = async (id: string, at: number, type: string) => {
      await createSubject(db.pool, {
        ...(await subjectIdentityEditor(db.pool, editor, 'editor')),
        target: { route: at, id },
        digest: new Uint8Array(32),
        item: { type, labels: { en: id } },
        release: { digest, release: bundledRelease },
      });
      return id;
    };
    await create(anchor, route, 'schema:Person');
    await create(role, route, 'skos:Concept');
    await create(arc, route, 'wd:Q2620972');
    await create(holder, route + 16, 'schema:Book');
    return { db, anchor, route, holder, role, arc, person: (at: number) => create(newId(at), at, 'schema:Person') };
  } catch (error) {
    await db.close();
    throw error;
  }
}

export type CreditFixture = Awaited<ReturnType<typeof creditFixture>>;

export async function checkCreditWindow(
  { db, anchor, route, role, arc }: CreditFixture,
  middle: boolean,
  joint: boolean,
) {
  const reader = createKernel({
    pool: db.pool,
    receiptKeys: testReceiptKeys(),
    routeKey: new Uint8Array(32).fill(1),
    tokens: ring,
  });
  const property = middle ? 'schema:translator' : 'schema:author';
  const name = `Inverse ${middle ? 'middle' : 'first'} page${joint ? '' : ' at fixed background'}`;
  const unrelated = unrelatedSemanticPopulation(`inverse-${middle ? 'middle' : 'first'}-unrelated`, route >>> 4);
  const { population, ids } = inverseHolders({ subject: anchor, property, role, arc });
  async function open(limit: number, offset: number, cursor?: string) {
    const query = new URLSearchParams({ property, filter: arc, limit: String(limit), language: 'en' });
    if (cursor) query.set('cursor', cursor);
    const response = await reader.handle(new Request(`https://kernel.test/v1/subjects/${anchor}/links?${query}`));
    const result = (await response.json()) as {
      links: { subject: string; statement: string; assertion: Statement; summary: { id: string } }[];
      next: string | null;
    };
    expect(response.status, JSON.stringify(result)).toBe(200);
    expect(result.links).toHaveLength(limit);
    expect(result.links.map((row) => row.subject)).toEqual(ids.slice(offset, offset + limit));
    for (const row of result.links) {
      expect(row.summary.id).toBe(row.subject);
      expect(row.assertion.id).toBe(row.statement);
      expect(row.assertion.value).toEqual({ type: 'value', content: anchor });
      expect(row.assertion.qualifiers.map((snak) => snak.value)).toEqual([
        { type: 'value', content: role },
        { type: 'value', content: arc },
      ]);
    }
    if (!result.next) throw new Error('Expected another inverse credit page');
    return result.next;
  }
  let cursor: string | undefined;
  let start = 0;
  const page = async () => {
    await open(25, start, cursor);
  };
  const report = await checkGrowth(db, {
    name,
    scales: [64, 512, 4096],
    bounds: { rows: 'constant' as const, blocks: 'constant' as const, statements: 'constant' as const },
    grow: async (_: GrowthDatabase, scale: number, previous: number) => {
      if (joint) await seedSemanticPopulation(db, unrelated.population, { from: previous * 500, to: scale * 500 });
      await seedSubjectBirths(db, population, { from: previous, to: scale });
      // New holders can sort before last scale's bookmark. Sign this scale's
      // current position before the first warm or measured read.
      start = middle ? Math.floor(scale / 2) : 0;
      cursor = undefined;
      // The receiver signs the bookmark with the real release, selection and
      // epoch. No forged cursor or offset query enters the measured operation.
      for (let offset = 0; offset < start; offset += 100)
        cursor = await open(Math.min(100, start - offset), offset, cursor);
    },
    prepare: async (_database, scale) => {
      await captureUnforcedIndexes(db, name, scale, page, {
        'semantic.subject': 'subject_pkey',
        'semantic.fact': 'fact_pkey',
        'semantic.outbound_link': 'outbound_link_present',
        'semantic.inbound_link': 'inbound_link_present',
      });
    },
    operation: page,
  });
  logGrowthSeeding(report);
  expect(report.samples).toHaveLength(3);
  expect(report.samples.map((sample) => sample.scale)).toEqual([64, 512, 4096]);
}
