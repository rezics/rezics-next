// Only the capacity fixture can launch instrumented listeners. Like the stock
// supervisor, this process never loads the app or the PostgreSQL driver for P2+.
import 'reylo/register';
import { createHash } from 'node:crypto';
import { closeSync, createReadStream, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import {
  listenerPorts,
  planHttpListeners,
  readHttpAddress,
  readHttpBudgets,
  runHttpListeners,
} from '../../../src/http/listeners.ts';

const child = parentPort && workerData?.listener?.kind === 'kernel-http-listener';
if (import.meta.main || child) {
  const shutdown = new AbortController();
  const stop = () => shutdown.abort();
  if (child) parentPort.once('message', stop);
  else {
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
  try {
    const env = process.env;
    const budgets = readHttpBudgets(env);
    const { port, normalQueueLimit } = readHttpAddress(env);
    const plan = child
      ? []
      : planHttpListeners(env, {
          permits: budgets.httpPermits,
          searchPermits: budgets.httpSearchPermits,
          connections: budgets.httpPoolSize,
          reserved: budgets.httpHealthPermits,
          bearer: budgets.httpBearerPermits,
          normalQueue: normalQueueLimit,
        });
    if (plan.length) {
      await runHttpListeners(
        port,
        plan,
        shutdown.signal,
        (url) => console.info(url),
        (listener, ordinal) =>
          new Worker(new URL(import.meta.url), {
            workerData: { listener, ordinal },
            transferList: listenerPorts(listener),
          }),
      );
    } else {
      const { serve } = await import('../../../../../scripts/performance/native-listener.mjs');
      await serve(child ? workerData.listener : undefined, child ? workerData.ordinal : 1, shutdown.signal, (url) =>
        child ? parentPort.postMessage(url) : console.info(url),
      );
    }
  } finally {
    if (child) parentPort.close();
    else {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    }
  }
}

// Called by the harness only after a clean group exit. The private prefix is
// unique per launch. Stream one sealed row sequence per listener, including
// an empty sequence for any listener the kernel never chose.
export async function combineCosts(prefix, count, output) {
  const listeners = [];
  const backend = { opened: 0, closed: 0 };
  let fields;
  for (let listener = 1; listener <= count; listener++) {
    const seal = JSON.parse(readFileSync(prefix + '.' + listener + '.json', 'utf8'));
    fields ??= seal.fields;
    if (
      seal.listener !== listener ||
      seal.workers !== count ||
      !Number.isSafeInteger(seal.rows) ||
      seal.rows < 0 ||
      !Array.isArray(fields) ||
      JSON.stringify(fields) !== JSON.stringify(seal.fields) ||
      !Number.isSafeInteger(seal.backend.opened) ||
      seal.backend.opened < 1 ||
      !Number.isSafeInteger(seal.backend.closed) ||
      seal.backend.closed < 0 ||
      seal.backend.closed > seal.backend.opened
    )
      throw new Error('Inconsistent listener cost seal');
    listeners.push({
      listener,
      backend: seal.backend,
      rows: seal.rows,
      digest: seal.digest,
      scheduler: seal.scheduler,
    });
    backend.opened += seal.backend.opened;
    backend.closed += seal.backend.closed;
  }
  const partial = output + '.partial';
  const fd = openSync(partial, 'wx', 0o600);
  try {
    try {
      const header = JSON.stringify({ backend, fields, listeners });
      writeFileSync(fd, header.slice(0, -1) + ',"rows":[');
      let any = false;
      for (const { listener, rows, digest } of listeners) {
        const hash = createHash('sha256');
        if (any && rows) writeFileSync(fd, ',');
        let seen = 0;
        for await (const chunk of createReadStream(prefix + '.' + listener)) {
          hash.update(chunk);
          for (let i = chunk.indexOf(10); i !== -1; i = chunk.indexOf(10, i + 1)) seen++;
          writeFileSync(fd, chunk);
        }
        if (seen !== rows || hash.digest('hex') !== digest) throw new Error('Incomplete listener costs');
        if (rows) any = true;
      }
      writeFileSync(fd, ']}');
    } finally {
      closeSync(fd);
    }
    renameSync(partial, output);
  } finally {
    rmSync(partial, { force: true });
  }
}
