import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { confirmPublishedFactProofs } from '../../src/semantic/book-list-fact-proof.ts';

test('published Book facts require exact live historical provenance and complete slot inputs', async () => {
  const id = 'aaaa0000-0000-7000-8000-345000000001';
  const candidate = 'bbbb0000-0000-7000-8000-345000000002';
  const account = 'cccc0000-0000-7000-8000-345000000003';
  const origin = {
    id,
    candidate,
    source: null,
    author: account,
    principal_kind: 'account',
    consent_account: null,
    disclosed: null,
    retracted: false,
  };
  const header = {
    id,
    type: 'schema:Book',
    visibility: 'visible',
    security: '1',
    release: 'r',
    revision: 2,
    source_epoch: 1,
    source_position: '4',
    redirect: null,
    account: null,
  };
  const locators: unknown[] = [];
  const slots = [{ property: 'schema:author', locators, slots: [] }];
  const holders: Parameters<typeof confirmPublishedFactProofs>[2] = [[id, { header, slotInputs: slots }]];
  const home = {
    partitionNo: 837,
    node: 'local',
    writeState: 'active' as const,
    movedTo: null,
    epoch: 1,
    position: 4n,
    revision: '2',
  };
  const homes = new Map([[home.partitionNo, home]]);
  const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const proof = {
    home: 837,
    epoch: 1,
    revision: '2',
    subject: 'trusted observation',
    inputs: hash([header, slots]),
    selected: [{ candidate, revision: 1 }],
    origins: hash([origin]),
  };
  let rows: Awaited<ReturnType<Parameters<typeof confirmPublishedFactProofs>[3]>> = [origin];
  let calls = 0;
  const confirm = () =>
    confirmPublishedFactProofs(new Map([[id, proof]]), homes, holders, async (keys) => {
      calls++;
      expect(keys).toEqual([{ route: 13392, id, candidate, revision: 1 }]);
      return rows;
    });
  expect(await confirm()).toEqual(new Set([id]));
  rows = [{ ...origin, principal_kind: null }];
  expect(await confirm()).toEqual(new Set());
  const otherAuthor = { ...origin, author: id };
  rows = [otherAuthor];
  expect(await confirm()).toEqual(new Set());
  rows = [];
  expect(await confirm()).toEqual(new Set());
  expect(calls).toBe(4);
  home.revision = '3';
  expect(await confirm()).toEqual(new Set());
  home.revision = '2';
  locators.push({
    id,
    candidate,
    property: 'schema:author',
    slot: id,
    order_key: 'a',
    source_revision: 1,
    source_security_revision: '1',
  });
  expect(await confirm()).toEqual(new Set());
  expect(calls).toBe(4);

  const sibling = 'dddd0000-0000-7000-8000-346000000004';
  const siblingHeader = { ...header, id: sibling };
  const siblingOrigin = { ...origin, id: sibling };
  homes.set(838, { ...home, partitionNo: 838 });
  const pair = new Map([
    [id, { ...proof, inputs: hash([header, slots]) }],
    [sibling, { ...proof, home: 838, inputs: hash([siblingHeader, slots]), origins: hash([siblingOrigin]) }],
  ]);
  const pairHolders: Parameters<typeof confirmPublishedFactProofs>[2] = [
    ...holders,
    [sibling, { header: siblingHeader, slotInputs: slots }],
  ];
  const readPair = (origins: typeof rows) => confirmPublishedFactProofs(pair, homes, pairHolders, async () => origins);
  expect(await readPair([origin, siblingOrigin])).toEqual(new Set([id, sibling]));
  expect(await readPair([siblingOrigin])).toEqual(new Set([sibling]));
  expect(await readPair([origin, origin, siblingOrigin])).toEqual(new Set([sibling]));
});
