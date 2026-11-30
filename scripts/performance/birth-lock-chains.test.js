import { expect, test } from 'bun:test';
import { classifyBirthLockSample } from './birth-lock-chains.js';

const key = { type: 'advisory', database: '5', classid: '1381646688', objid: '3', objsubid: 2 };
const xid = { type: 'transactionid', xid: '123' };
const sample = () => ({
  database: '5',
  start: 'begin',
  end: 'end',
  truncated: false,
  activity: [
    { pid: 1, app: 'capacity-http', state: 'active', wait_event_type: 'Lock', wait_event: 'advisory' },
    { pid: 2, app: 'capacity-http', state: 'active', wait_event_type: 'Lock', wait_event: 'transactionid' },
    { pid: 3, app: 'capacity-worker', state: 'active' },
  ],
  edges: [
    { depth: 1, pid: 1, blockers: [2] },
    { depth: 2, pid: 2, blockers: [3] },
  ],
  locks: [
    { pid: 1, granted: false, mode: 'ExclusiveLock', tag: key },
    { pid: 2, granted: true, mode: 'ExclusiveLock', tag: key },
    { pid: 2, granted: false, mode: 'ShareLock', tag: xid },
    { pid: 3, granted: true, mode: 'ExclusiveLock', tag: xid },
  ],
});

const first = (s) => classifyBirthLockSample(s).chains[0];
test('matched granted birth and worker XID edges do not identify a table', () => {
  expect(first(sample())).toMatchObject({ secondRole: 'capacity-worker', xid: '123', relation: null });
});
test('soft predecessor cannot become the upstream holder', () => {
  const s = sample();
  s.locks[1].granted = false;
  expect(first(s).observation).toBe('queued predecessor');
});
test('different advisory namespace or XID and a queued worker are not granted edges', () => {
  const s = sample();
  s.locks[1].tag = { ...key, objsubid: 1 };
  expect(first(s).observation).toBe('unresolved first edge');
  s.locks[1].tag = key;
  s.locks[3].tag = { type: 'transactionid', xid: '124' };
  expect(first(s).observation).toContain('unclassified second');
  s.locks[3].tag = xid;
  s.locks[3].granted = false;
  expect(first(s).observation).toContain('queued second');
  s.locks[3].mode = 'ShareLock';
  expect(first(s).observation).toContain('unclassified second');
});
test('non-lock wait, hidden holder, or blocker disappearance keep attribution censored', () => {
  const s = sample();
  s.activity[1].wait_event_type = 'IO';
  expect(first(s).observation).toContain('unresolved second');
  s.activity = s.activity.filter((a) => a.pid !== 2);
  expect(first(s).observation).toContain('unresolved second');
  s.edges[0].blockers = [0];
  expect(first(s).observation).toBe('unresolved first edge');
  s.edges[0].blockers = [];
  expect(first(s).observation).toBe('unresolved first edge');
});
test('a granted worker birth key is reported as a direct counterexample; caps are preserved', () => {
  const s = sample();
  s.activity[1].app = 'capacity-worker';
  s.truncated = true;
  expect(classifyBirthLockSample(s)).toMatchObject({
    truncated: true,
    chains: [{ firstRole: 'capacity-worker', secondPid: 3 }],
  });
});
