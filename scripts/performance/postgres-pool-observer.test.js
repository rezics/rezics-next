import { expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import { observePostgresPools } from './postgres-pool-observer.js';

test('cumulative held service counts only the portion of each lease between two snapshots', async () => {
  let time = 0;
  class Pool extends EventEmitter {
    options = { database: 'catalogue', max: 2 };
    totalCount = 2;
    idleCount = 2;
    waitingCount = 0;
    connect() {
      const client = {};
      this.idleCount--;
      this.emit('acquire', client);
      return Promise.resolve({
        release: () => {
          this.idleCount++;
          this.emit('release', null, client);
        },
      });
    }
  }
  const pool = new Pool();
  const observer = observePostgresPools(Pool, () => time);
  const service = () => observer.snapshot().pools[0].holdServiceMs;
  try {
    const first = await pool.connect();
    time = 4;
    const opening = service();
    time = 6;
    const second = await pool.connect();
    time = 9;
    first.release();
    time = 12;
    const closing = service();
    expect(closing - opening).toBe(11);
    expect(observer.snapshot().counts.hold1.totalMs).toBe(9);
    time = 15;
    second.release();
    time = 20;
    expect(service()).toBe(18);
    expect(service()).toBe(observer.snapshot().counts.hold1.totalMs);
  } finally {
    observer.stop();
  }
});

test('borrowed pool receivers share one physical queue while independently constructed pools retain their own measurements', async () => {
  let time = 0;
  class Pool extends EventEmitter {
    options = { database: 'catalogue', max: 1 };
    totalCount = 1;
    idleCount = 1;
    waitingCount = 0;
    ended = false;
    connect(callback) {
      const client = { release: () => this.emit('release', null, client) };
      time += 2;
      this.emit('acquire', client);
      if (callback) return callback(null, client, client.release);
      return Promise.resolve(client);
    }
  }
  const pool = new Pool();
  const observer = observePostgresPools(Pool, () => time);
  try {
    for (let i = 0; i < 80; i++) {
      const borrowed = Object.create(pool);
      await new Proxy(borrowed, {}).connect((error, client, release) => {
        expect(error).toBeNull();
        time += 3;
        release();
      });
    }
    const other = new Pool();
    const client = await other.connect();
    time += 7;
    client.release();
    const { pools, counts } = observer.snapshot();
    expect(pools.map(({ physical }) => physical)).toEqual([1, 1]);
    expect(counts.checkout1).toEqual({ count: 80, totalMs: 160, maxMs: 2 });
    expect(counts.hold1).toEqual({ count: 80, totalMs: 240, maxMs: 3 });
    expect(counts.checkout2.count).toBe(1);
    expect(counts.hold2).toEqual({ count: 1, totalMs: 7, maxMs: 7 });
    expect(pool.listenerCount('acquire')).toBe(1);
    expect(pool.listenerCount('release')).toBe(1);
    other.ended = true;
    expect(observer.snapshot().pools).toHaveLength(1);
    expect(other.listenerCount('release')).toBe(0);
  } finally {
    observer.stop();
  }
  expect(pool.listenerCount('acquire')).toBe(0);
  expect(pool.listenerCount('release')).toBe(0);
});
