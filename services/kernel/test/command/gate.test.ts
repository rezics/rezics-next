import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { Pool } from 'pg';
import { enterCommandGate } from '../../src/command/gate.ts';

test('the same home waits while an independent home can enter', async () => {
  const pool = new Pool();
  const until = Date.now() + 5000;
  const first = await enterCommandGate(pool, 1, until);
  assert(first.status === 'acquired');

  let entered = false;
  const waiting = enterCommandGate(pool, 1, until).then((gate) => {
    entered = true;
    return gate;
  });
  const unrelated = await enterCommandGate(pool, 3, until);
  assert(unrelated.status === 'acquired');
  unrelated.release();
  assert.equal(entered, false);

  first.release();
  const next = await waiting;
  assert(next.status === 'acquired');
  next.release();
  await pool.end();
});

test('a timed-out waiter leaves the holder and the next waiter in order', async () => {
  const pool = new Pool();
  const first = await enterCommandGate(pool, 1, Date.now() + 5000);
  assert(first.status === 'acquired');
  const expired = await enterCommandGate(pool, 1, Date.now() + 20);
  assert.equal(expired.status, 'deadline');
  let entered = false;
  const waiting = enterCommandGate(pool, 1, Date.now() + 5000).then((gate) => {
    entered = true;
    return gate;
  });
  await Promise.resolve();
  assert.equal(entered, false);
  first.release();
  const home = await waiting;
  assert(home.status === 'acquired');
  home.release();
  await pool.end();
});
