import { expect, spyOn } from 'bun:test';
import * as bun from 'bun';
import { Database } from 'bun:sqlite';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as http from 'node:http';
import * as https from 'node:https';
import * as childProcess from 'node:child_process';

// Converters are synchronous. Keep the guards installed only for the observed calls.
export function withoutIO(run: () => void) {
  const spies: { mockRestore(): void }[] = [];
  const attempts: string[] = [];
  function deny<T extends object>(target: T, key: keyof T) {
    spies.push(
      spyOn(target, key as never).mockImplementation((() => {
        attempts.push(String(key));
        throw new Error('Unexpected source I/O');
      }) as never),
    );
  }
  try {
    const rejectFetch = () => {
      attempts.push('fetch');
      throw new Error('Unexpected source I/O');
    };
    spies.push(spyOn(globalThis, 'fetch').mockImplementation(Object.assign(rejectFetch, { preconnect: rejectFetch })));
    if (typeof bun.SQL === 'function') deny(bun, 'SQL');
    if (typeof Bun.SQL === 'function') deny(Bun, 'SQL');
    for (const key of ['file', 'write', 'spawn', 'spawnSync', 'connect', 'listen'] as const) deny(Bun, key);
    for (const key of ['readFileSync', 'writeFileSync', 'openSync', 'readdirSync'] as const) deny(fs, key);
    for (const key of ['query', 'prepare', 'run', 'exec'] as const) deny(Database.prototype, key);
    deny(net.Socket.prototype, 'connect');
    for (const key of ['connect', 'createConnection'] as const) deny(net, key);
    for (const boundary of [http, https]) for (const key of ['get', 'request'] as const) deny(boundary, key);
    for (const key of ['exec', 'execSync', 'execFile', 'execFileSync', 'spawn', 'spawnSync', 'fork'] as const)
      deny(childProcess, key);
    run();
    // Also catch attempts swallowed by the converter.
    expect(attempts).toEqual([]);
  } finally {
    for (const spy of spies.reverse()) spy.mockRestore();
  }
}

export function expectLinearGrowth(samples: { inputBytes: number; returnBytes: number }[], cap: number) {
  expect(samples).toHaveLength(3);
  const slopes: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]!;
    expect(sample.inputBytes).toBeLessThanOrEqual(cap);
    expect(sample.returnBytes).toBeGreaterThan(0);
    if (i === 0) continue;
    const previous = samples[i - 1]!;
    expect(sample.inputBytes).toBeGreaterThan(previous.inputBytes);
    expect(sample.returnBytes).toBeGreaterThan(previous.returnBytes);
    slopes.push((sample.returnBytes - previous.returnBytes) / (sample.inputBytes - previous.inputBytes));
  }
  expect(samples[2]!.inputBytes).toBeGreaterThan(cap * 0.9);
  expect(slopes[0]!).toBeLessThanOrEqual(8);
  // Allow 1% for numeric serialization boundaries in the entire return.
  // A larger input interval must not produce an increasing marginal byte slope.
  expect(slopes[1]!).toBeLessThanOrEqual(slopes[0]! * 1.01);
}
