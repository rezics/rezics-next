import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { createConnection, type Socket } from 'node:net';
import { Worker } from 'node:worker_threads';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { ADMISSION_LIMITS } from '../../src/http/admission-limits.ts';
import { DEFAULT_BODY_LIMIT } from '../../src/http/body.ts';
import { planHttpListeners, type HttpListener } from '../../src/http/listeners.ts';
import { LIBRARY_ARCHIVE_LIMITS } from '../../src/library/library-archive.ts';
import { newId } from '../../src/route/route.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

function listener(plan: Omit<HttpListener, 'port'>, env: NodeJS.ProcessEnv, port = 0) {
  const worker = new Worker(new URL('../../src/http/listener-worker.ts', import.meta.url), {
    workerData: { ...plan, port },
    env,
  });
  const ready = Promise.withResolvers<URL>();
  const exited = Promise.withResolvers<number>();
  const startup = setTimeout(() => ready.reject(new Error('Kernel listener startup timed out')), 60_000);
  worker.once('message', (origin: string) => ready.resolve(new URL(origin)));
  worker.once('error', ready.reject);
  worker.once('exit', (code) => {
    ready.reject(new Error(`Kernel listener exited with status ${code}`));
    exited.resolve(code);
  });
  return {
    ready: ready.promise.finally(() => clearTimeout(startup)),
    async stop() {
      worker.postMessage('stop');
      const timeout = setTimeout(() => void worker.terminate(), 5_000);
      try {
        expect(await exited.promise).toBe(0);
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

async function waitForBytes(counter: Int32Array, expected: number) {
  const deadline = performance.now() + 2_000;
  while (Atomics.load(counter, 0) !== expected && performance.now() < deadline) await Bun.sleep(5);
  expect(Atomics.load(counter, 0)).toBe(expected);
}

function openBody(origin: URL, path: string, bytes: number) {
  const socket = createConnection(Number(origin.port), origin.hostname, () => {
    socket.write(
      [
        `POST ${path} HTTP/1.1`,
        `Host: ${origin.host}`,
        'Content-Type: application/json',
        `Content-Length: ${bytes}`,
        'Idempotency-Key: "listener-capacity-probe"',
        'Connection: close',
        '',
        '{',
      ].join('\r\n'),
    );
  });
  socket.on('error', () => socket.destroy());
  // Consume the response so the listener can close the connection after the body ends.
  socket.resume();
  return socket;
}

const bodyPadding = Buffer.alloc(256 * 1024, ' ');

async function finishBody(socket: Socket, bytes: number) {
  const reply = Promise.withResolvers<number>();
  let header = '';
  const receive = (chunk: Buffer) => {
    header += chunk.toString('latin1');
    const line = header.indexOf('\r\n');
    if (line === -1) return;
    socket.off('data', receive);
    reply.resolve(Number(header.slice(0, line).split(' ')[1]));
  };
  socket.on('data', receive);
  socket.once('close', () => reply.resolve(0));
  for (let remaining = bytes - 2; remaining > 0;) {
    const chunk = bodyPadding.subarray(0, Math.min(remaining, bodyPadding.length));
    await new Promise<void>((resolve, reject) => socket.write(chunk, (error) => (error ? reject(error) : resolve())));
    remaining -= chunk.length;
  }
  socket.write('}');
  return reply.promise;
}

test.skipIf(process.platform !== 'linux').each([
  ['mounted listener workers share body capacity while native bearer verification is saturated', false],
  ['mounted shared-port listeners drain repeated parser and bearer saturation', true],
] as const)(
  '%s',
  async (_name, sharedPort) => {
    const settings = { permits: 5, connections: 7, reserved: 3, bearer: 3 };
    const plan = planHttpListeners({ KERNEL_HTTP_WORKERS: '2' }, settings);
    expect(plan[0]!.writerHomes).toBe(plan[1]!.writerHomes!);
    expect(plan[0]!.writerHomes?.byteLength).toBe(settings.permits * Int32Array.BYTES_PER_ELEMENT);
    expect(plan[0]!.writerHomes).not.toBe(plan[0]!.ingressBody.shared);
    const reserved = new Int32Array(plan[0]!.ingressBody.shared);
    const observer = new Pool({ connectionString: databaseUrl, max: 2 });
    const signing = await generateKeyPair('ES256');
    const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'listener-capacity', alg: 'ES256' };
    const issuer = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => Response.json({ keys: [jwk] }),
    });
    const audience = 'https://kernel-listener.test';
    const key = () => randomBytes(32).toString('base64url');
    const env = {
      ...process.env,
      KERNEL_HOSTNAME: '127.0.0.1',
      KERNEL_ROUTE_KEY: key(),
      KERNEL_SESSION_KEYS: `1:${key()}`,
      KERNEL_RECEIPT_KEYS: `1:${key()}`,
      KERNEL_WRITE_RATE_SECRET: key(),
      AUTH_ISSUER: issuer.url.origin,
      AUTH_AUDIENCE: audience,
      AUTH_JWKS_URL: new URL('/jwks', issuer.url).href,
    };
    const listeners: ReturnType<typeof listener>[] = [];
    const sockets: Socket[] = [];
    const bearerRequests: Promise<number>[] = [];
    const abort = new AbortController();
    const subjectPath = '/v1/subjects';
    const reportPath = '/v1/reports';
    const recoveryPath = '/v1/libraryArchiveCollectionRecoveries';
    const missingSubject = `${subjectPath}/${newId(0x42)}`;
    const start = (index: number, port = 0) => {
      const database = new URL(databaseUrl);
      database.searchParams.set('application_name', `listener-capacity-${index}`);
      const running = listener(plan[index]!, { ...env, DATABASE_URL: database.href }, port);
      listeners.push(running);
      return running.ready;
    };
    const hold = (origin: URL, path: string, bytes: number) => {
      const socket = openBody(origin, path, bytes);
      sockets.push(socket);
      return socket;
    };
    const probe = (origin: URL, path: string) =>
      fetch(new URL(path, origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': '"listener-capacity-probe"' },
        body: '{}',
        signal: AbortSignal.timeout(2_000),
      });
    const expectRefusal = async (origin: URL, path: string) => {
      const response = await probe(origin, path);
      expect([response.status, response.headers.get('retry-after')]).toEqual([503, '1']);
      expect(await response.json()).toMatchObject({ code: 'overloaded' });
    };
    const workerSessions = async (blocked = false) =>
      (
        await observer.query<{ application_name: string; count: number }>(
          `
      SELECT application_name, count(*)::int AS count
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND application_name IN ('listener-capacity-0', 'listener-capacity-1')
        AND (NOT $1 OR cardinality(pg_blocking_pids(pid)) > 0)
      GROUP BY application_name
      ORDER BY application_name
    `,
          [blocked],
        )
      ).rows.map(({ count }) => count);

    try {
      const first = await start(0);
      const origins = [first, await start(1, sharedPort ? Number(first.port) : 0)] as const;
      expect(origins[0].port === origins[1].port).toBe(sharedPort);
      expect(await workerSessions()).toEqual([6, 4]);
      const issued = Math.floor(Date.now() / 1_000);
      const token = await new SignJWT({
        client_id: 'fixture',
        scope: '',
        authn_epoch: 1,
        auth_time: issued,
        amr: ['pwd'],
      })
        .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
        .setIssuer(issuer.url.origin)
        .setAudience(audience)
        .setSubject(newId(0x42))
        .setIssuedAt(issued)
        .setExpirationTime(issued + 120)
        .sign(signing.privateKey);
      const authorization = { authorization: `Bearer ${token}`, ...(sharedPort && { connection: 'close' }) };
      const verify = async (origin: URL) => {
        const response = await fetch(new URL(missingSubject, origin), {
          headers: authorization,
          signal: abort.signal,
        });
        await response.arrayBuffer();
        return response.status;
      };
      // The signed token reaches the real account read and fails because the actor does not exist.
      expect(await Promise.all(origins.map(verify))).toEqual([401, 401]);

      const largest = Math.ceil(LIBRARY_ARCHIVE_LIMITS().uploadBytes / 3) * 4 + 128;
      const slots = settings.permits + ADMISSION_LIMITS.queue;
      const capacity = slots * DEFAULT_BODY_LIMIT + 2 * largest;
      if (sharedPort) {
        const admitted = settings.bearer + ADMISSION_LIMITS.queue;
        const offered = 3 * admitted;
        const measurements: { beforeBytes: number; peakBytes: number; drainedBytes: number }[] = [];
        for (let round = 0; round < 3; round++) {
          const beforeBytes = process.memoryUsage.rss();
          let peakBytes = beforeBytes;
          const sampleRss = () => (peakBytes = Math.max(peakBytes, process.memoryUsage.rss()));
          const sampler = setInterval(sampleRss, 30);
          try {
            const wave = [
              ...Array.from({ length: slots }, () => ({ path: subjectPath, bytes: DEFAULT_BODY_LIMIT })),
              { path: recoveryPath, bytes: largest },
              { path: recoveryPath, bytes: largest },
            ].map(({ path, bytes }) => ({ socket: hold(first, path, bytes), bytes }));
            await waitForBytes(reserved, capacity);
            const lock = await observer.connect();
            let settled: Promise<number[]>;
            let refusals = 0;
            try {
              await lock.query('BEGIN');
              await lock.query('LOCK TABLE access.account IN ACCESS EXCLUSIVE MODE');
              const full = Promise.withResolvers<void>();
              const requests = Array.from({ length: offered }, () =>
                verify(first).then((status) => {
                  if (status === 503 && ++refusals === offered - admitted) full.resolve();
                  return status;
                }),
              );
              bearerRequests.push(...requests);
              settled = Promise.all(requests);
              void settled.catch(() => {});
              const timeout = setTimeout(
                () => full.reject(new Error(`Shared-port bearer wave observed ${refusals} early refusals`)),
                1_400,
              );
              try {
                await full.promise;
              } finally {
                clearTimeout(timeout);
              }
              const health = await fetch(new URL('/health', first), { signal: AbortSignal.timeout(1_000) });
              expect([health.status, await health.json()]).toEqual([200, { status: 'ok' }]);
              await expectRefusal(first, reportPath);
              expect(await workerSessions(true)).toEqual(plan.map(({ limits }) => limits.bearer));
              expect(Atomics.load(reserved, 0)).toBe(capacity);
              expect(refusals).toBe(offered - admitted);
            } finally {
              try {
                await lock.query('ROLLBACK');
              } finally {
                lock.release();
              }
            }
            const statuses = await settled;
            expect(statuses.filter((status) => status === 503)).toHaveLength(offered - admitted);
            expect(statuses.filter((status) => status === 401)).toHaveLength(admitted);
            expect(await Promise.all(wave.map(({ socket, bytes }) => finishBody(socket, bytes)))).toEqual(
              wave.map(() => 400),
            );
            await waitForBytes(reserved, 0);
            sampleRss();
            measurements.push({ beforeBytes, peakBytes, drainedBytes: process.memoryUsage.rss() });
          } finally {
            clearInterval(sampler);
          }
        }
        console.info(
          'Shared-port parser and bearer waves',
          JSON.stringify({ capacity, offered, admitted, measurements }),
        );
        expect(await workerSessions()).toEqual([6, 4]);
        return;
      }
      const handoffBytes = 128;
      for (const origin of origins) hold(origin, recoveryPath, largest);
      hold(origins[0], `${missingSubject}:hide`, DEFAULT_BODY_LIMIT);
      for (let slot = 1; slot < slots - 1; slot++)
        hold(origins[slot % origins.length]!, subjectPath, DEFAULT_BODY_LIMIT);
      hold(origins[0], subjectPath, DEFAULT_BODY_LIMIT - handoffBytes);
      const handoff = hold(origins[0], subjectPath, handoffBytes);
      await waitForBytes(reserved, capacity);
      await expectRefusal(origins[1], reportPath);

      const lock = await observer.connect();
      let settled: Promise<number[]>;
      try {
        await lock.query('BEGIN');
        await lock.query('LOCK TABLE access.account IN ACCESS EXCLUSIVE MODE');
        const groups = origins.map((origin, index) =>
          Array.from({ length: plan[index]!.limits.queue + plan[index]!.limits.bearer + 1 }, () => verify(origin)),
        );
        bearerRequests.push(...groups.flat());
        settled = Promise.all(bearerRequests);
        void settled.catch(() => {});
        // A refusal in each group proves the local waiting positions have been offered.
        expect(await Promise.all(groups.map((group) => Promise.race(group)))).toEqual([503, 503]);
        await Promise.all([
          expectRefusal(origins[1], reportPath),
          ...origins.map(async (origin) => {
            const health = await fetch(new URL('/health', origin), { signal: AbortSignal.timeout(1_000) });
            expect([health.status, await health.json()]).toEqual([200, { status: 'ok' }]);
          }),
        ]);
        expect(await workerSessions(true)).toEqual([2, 1]);
        expect(Atomics.load(reserved, 0)).toBe(capacity);
      } finally {
        try {
          await lock.query('ROLLBACK');
        } finally {
          lock.release();
        }
      }
      const statuses = await settled;
      expect(statuses.filter((status) => status === 503)).toHaveLength(origins.length);
      expect(statuses.filter((status) => status === 401)).toHaveLength(statuses.length - origins.length);

      handoff.write(' '.repeat(handoffBytes - 1));
      await waitForBytes(reserved, capacity - handoffBytes);
      hold(origins[1], reportPath, handoffBytes);
      await waitForBytes(reserved, capacity);
      await expectRefusal(origins[0], subjectPath);
      for (const socket of sockets) socket.destroy();
      await waitForBytes(reserved, 0);
      expect(await Promise.all(origins.map(verify))).toEqual([401, 401]);
    } finally {
      abort.abort();
      for (const socket of sockets) socket.destroy();
      await Promise.allSettled(bearerRequests);
      try {
        await Promise.all(listeners.map((running) => running.stop()));
        expect(await workerSessions()).toEqual([]);
      } finally {
        await Promise.all([issuer.stop(true), observer.end()]);
      }
    }
  },
  130_000,
);
