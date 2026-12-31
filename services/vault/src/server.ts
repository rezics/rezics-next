import { provision, release, validateCustody } from './managed.ts';
import { domainOf, mutationMessage } from '@rezics/vault/protocol';
import { verifySignature } from './store.ts';
import { Elysia, NotFound, ParseError, ValidationError } from 'elysia';
import { Pool } from 'pg';
import type { Device, Identity, Profile, SyncOverview } from '@rezics/vault/protocol';
import { authenticate, closeIdentity, identityRoutes } from './identity.ts';
import {
  create,
  directories,
  enter,
  events,
  Fault,
  person,
  Query,
  requireThat,
  revokeDevice,
  rewrap,
  type Session,
} from './store.ts';
import { hosted } from './access.ts';
import { changes } from './changes.ts';
import { expireUploadPage, putChunk, readChunk, uploadStatus } from './objects.ts';
import { commit, membership, push } from './history.ts';
import { destroy, reconcile } from './erasure.ts';
import { input } from './input.ts';
import * as trusted from './trusted.ts';
import { delegatedAccount, releaseKey, resetByContact } from './takeover.ts';
import { alertAfterCommit, startAlerts } from './alerts.ts';
import { clearEmergency, emergency, emergencyAudit, emergencyList } from './emergency.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
pool.on('error', () => console.error('Vault lost an idle database connection.'));
const origins = new Set(
  process.env.VAULT_ORIGINS?.split(',')
    .map((value) => value.trim())
    .filter(Boolean),
);
const subscribers = new Set<{ actor: string; device: string; send: () => void; close: () => void }>();

let draining = false;
const active = new Set<Promise<unknown>>();

// A disconnected client can leave its transaction running after HTTP closes.
async function track<T>(operation: Promise<T>) {
  active.add(operation);
  try {
    return await operation;
  } finally {
    active.delete(operation);
  }
}

function hints(actor: string, device: string, request: Request) {
  if (draining) return new Response(null, { status: 503 });
  const { signal } = request;
  const encode = new TextEncoder();
  let dispose: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (line: string) => {
        if ((controller.desiredSize ?? 0) > 0) controller.enqueue(encode.encode(line));
      };
      // One check at a time per stream. If a later edit arrives during the
      // check, deliver its hint only after checking that newer change too.
      let checking = false;
      let changed = false;
      // Hints carry no data. Keep the Account check on the ten-second heartbeat
      // even when edits arrive continuously or a prior check is still running.
      let heartbeat = false;
      const send = async (change = true): Promise<void> => {
        if (!subscribers.has(listener)) return;
        changed ||= change;
        heartbeat ||= !change;
        if (checking) return;
        checking = true;
        try {
          do {
            const hint = changed;
            const scope = heartbeat ? 'stream' : 'hint';
            changed = false;
            heartbeat = false;
            await track(authorized(request, (s) => requireThat(s.actor === actor, 403), undefined, scope));
            if (!subscribers.has(listener)) return;
            write(hint ? 'data: changed\n\n' : ': keepalive\n\n');
          } while (changed || heartbeat);
        } catch {
          close();
        } finally {
          checking = false;
        }
      };
      const close = () => {
        if (!subscribers.has(listener)) return;
        dispose();
        controller.close();
      };
      const listener = { actor, device, send, close };
      const ping = setInterval(() => void send(false), 10000);
      const expire = setTimeout(close, 60000);
      dispose = () => {
        subscribers.delete(listener);
        clearInterval(ping);
        clearTimeout(expire);
        signal.removeEventListener('abort', close);
      };
      subscribers.add(listener);
      signal.addEventListener('abort', close, { once: true });
      if (signal.aborted) close();
      else write('data: changed\n\n');
    },
    cancel() {
      dispose();
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}

function stop(): never {
  console.error('Vault stopped. Check database and independent erasure journal custody before restart.');
  process.exit(1);
}

async function authorized<T>(
  request: Request,
  work: (s: Session, identity: Identity, digest: string, created: boolean) => T | Promise<T>,
  body?: unknown,
  scope: 'vault' | 'stream' | 'hint' | 'recovery' | 'emergency' | 'request' | 'managed' | Profile = 'vault',
): Promise<T> {
  const streaming = scope === 'stream' || scope === 'hint';
  const credentials = await authenticate(request, body, streaming ? scope : undefined);
  requireThat(credentials, 401);
  const db = await pool.connect();
  const tx = new Query(db);
  let discard = false;
  try {
    await db.query('BEGIN');
    const url = new URL(request.url);
    const delegation = credentials.delegation;
    if (delegation) requireThat(scope === 'vault' || streaming, 403);
    // Sign-out and expiry can race the external access check.
    requireThat(
      await tx.first(
        `SELECT 1 FROM vault_sessions WHERE digest=$1 AND expires>clock_timestamp()
           AND (domain='independent' OR released IS NOT NULL OR $2) FOR ${scope === 'managed' ? 'UPDATE' : 'SHARE'}`,
        credentials.digest,
        scope === 'managed',
      ),
      401,
    );
    const managed = credentials.domain === 'managed';
    if (scope === 'managed') requireThat(managed && !delegation, 403);
    if (managed) {
      requireThat(!delegation && typeof scope !== 'object' && scope !== 'request' && scope !== 'recovery', 403);
    }
    const created = scope === 'managed' && (await provision(tx, credentials.digest, credentials.account));
    const profile = typeof scope === 'object' ? scope : undefined;
    const account = delegation
      ? await delegatedAccount(tx, delegation, credentials.account, credentials.device)
      : credentials.account;
    if (delegation) requireThat(account === credentials.owner, 403);
    const { session, identity }: { session: Session; identity: Identity } = await enter(
      tx,
      account,
      credentials.device,
      credentials.installation,
      credentials.domain,
      profile,
      streaming,
    );
    if (delegation) {
      session.delegated = true;
      identity.account = credentials.account;
    }
    // Create, cancel and single-use claim can run while locked.
    // These operations require the specific installation and session. Authority follows the handler, independently of URL spelling.
    if (request.method !== 'GET' && scope !== 'request' && scope !== 'managed') {
      const signature = request.headers.get('X-Vault-Proof');
      requireThat(signature && signature.length === 88, 403);
      const message = await mutationMessage(session.device, request.method, url.pathname + url.search, body);
      await verifySignature(identity.signingKey, signature, message);
    }
    const result = await work(session, identity, credentials.digest, created);
    await db.query('COMMIT');
    if ((scope === 'recovery' || scope === 'emergency') && session.changed.size) alertAfterCommit();
    if (session.changed.size) {
      for (const listener of subscribers) {
        if (!session.changed.has(listener.actor)) continue;
        if (session.revokedDevice === listener.device) listener.close();
        else listener.send();
      }
    }
    return result;
  } catch (error) {
    if (tx.irreversible) stop();
    try {
      await db.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    db.release(discard);
  }
}

function recoveryCall<T>(
  request: Request,
  work: (s: Session, identity: Identity, digest: string) => T | Promise<T>,
  body?: unknown,
) {
  return authorized(request, work, body, 'recovery');
}

function devices(s: Session) {
  return s.tx.rows<Device>(
    'SELECT id,label,last_seen AS "lastSeen",revoked FROM vault_devices WHERE profile=$1 ORDER BY last_seen DESC',
    s.actor,
  );
}

const app = new Elysia()
  .onRequest(({ request, set }) => {
    const origin = request.headers.get('origin');
    set.headers['cache-control'] = 'no-store';
    set.headers.vary = 'Origin';
    if (origin && origins.has(origin)) {
      set.headers['access-control-allow-origin'] = origin;
      set.headers['access-control-allow-methods'] = 'GET, PUT, POST, DELETE, OPTIONS';
      set.headers['access-control-allow-headers'] =
        'Authorization, Content-Type, X-Vault-Device, X-Vault-Proof, X-Vault-Installation, X-Vault-Session-Proof';
    }
  })
  .onError('global', ({ error }) => {
    const status =
      error instanceof Fault
        ? error.status
        : error instanceof NotFound
          ? 404
          : error instanceof ParseError || error instanceof ValidationError
            ? 400
            : (error as { code?: string })?.code === '23505'
              ? 409
              : 503;
    return Response.json({ error: 'Vault request failed.' }, { status });
  })
  .options('/v1/*', () => new Response(null, { status: 204 }))
  .get('/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  })
  .use(identityRoutes)
  .post('/v1/login/managed', ({ request, body }) =>
    authorized(
      request,
      (s, profile, digest, created) => release(s, profile, digest, input.managed(body), created),
      body,
      'managed',
    ),
  )
  .get('/v1/sync', ({ request }) =>
    authorized<SyncOverview>(request, async (s, profile) => ({
      profile,
      directories: await directories(s),
      devices: await devices(s),
      recovery: s.delegated ? { canEnroll: false, trusted: [], requests: [] } : await trusted.recoveryInbox(s),
      emergency: s.delegated ? [] : await emergencyList(s),
    })),
  )
  .post('/v1/emergency', ({ request, body }) =>
    authorized(request, (s) => emergency(s, input.emergency(body)), body, 'emergency'),
  )
  .get('/v1/emergency/audit', ({ request, query }) =>
    authorized(
      request,
      (s) => emergencyAudit(s, query.before === undefined ? null : input.count(query.before)),
      undefined,
      'emergency',
    ),
  )
  .get('/v1/profile', ({ request }) => authorized(request, (_, identity) => identity))
  .get('/v1/recovery/trust/:id', ({ request, params }) =>
    recoveryCall(request, (s, _, digest) => trusted.deviceWrap(s, input.id(params.id), digest)),
  )
  .put('/v1/recovery/trust', ({ request, body }) => recoveryCall(request, (s, i) => trusted.enroll(s, i, body), body))
  .delete('/v1/recovery/trust/:id', ({ request, params }) =>
    recoveryCall(request, (s) => trusted.disable(s, input.id(params.id))),
  )
  .post('/v1/recovery/request', ({ request, body }) =>
    authorized(request, (s, _, digest) => trusted.ask(s, digest, body), body, 'request'),
  )
  .post('/v1/recovery/cancel', ({ request, body }) =>
    authorized(
      request,
      (s, _, digest) => trusted.cancel(s, input.id((body as { id?: unknown })?.id), digest),
      body,
      'request',
    ),
  )
  .get('/v1/recovery/request/:id', ({ request, params }) =>
    recoveryCall(request, (s, _, digest) => trusted.ready(s, input.id(params.id), digest)),
  )
  .post('/v1/recovery/request/:id/claim', ({ request, params, body }) =>
    authorized(request, (s, _, digest) => trusted.claim(s, input.id(params.id), digest), body, 'request'),
  )
  .delete('/v1/recovery/request/:id', ({ request, params }) =>
    recoveryCall(request, (s) => trusted.cancel(s, input.id(params.id))),
  )
  .put('/v1/recovery/request/:id', ({ request, params, body }) =>
    recoveryCall(request, (s, i, digest) => trusted.approve(s, i, input.id(params.id), body, digest), body),
  )
  .post('/v1/recovery/request/:id/complete', ({ request, params, body }) =>
    recoveryCall(request, (s, _, digest) => trusted.complete(s, input.id(params.id), digest, body), body),
  )
  .post('/v1/takeovers/:id', ({ request, params, body }) =>
    recoveryCall(request, (s) => releaseKey(s, input.id(params.id)), body),
  )
  .put('/v1/takeovers/:id/key', ({ request, params, body }) =>
    recoveryCall(request, (s) => resetByContact(s, input.id(params.id), body), body),
  )
  .put('/v1/profile', ({ request, body }) => authorized(request, (_, identity) => identity, body, input.profile(body)))
  .put('/v1/profile/key', ({ request, body }) =>
    authorized(
      request,
      (s) => {
        const { previous, protectionId, wrappedKey } = input.key(body);
        return rewrap(s, previous, protectionId, wrappedKey);
      },
      body,
    ),
  )
  .get('/v1/people/:id', ({ request, params }) =>
    authorized(request, (s) => {
      const id = input.id(params.id);
      requireThat(domainOf(id) === domainOf(s.actor), 403);
      return person(s.tx, id);
    }),
  )
  .get('/v1/devices', ({ request }) => authorized(request, devices))
  .put('/v1/devices/:id/label', ({ request, params, body }) =>
    authorized(
      request,
      async (s) => {
        const label = input.label(body);
        const updated = await s.tx.first(
          'UPDATE vault_devices SET label=$3::jsonb WHERE profile=$1 AND id=$2 AND NOT revoked RETURNING id',
          s.actor,
          input.id(params.id),
          JSON.stringify(label),
        );
        requireThat(updated, 404);
        s.changed.add(s.actor);
        return { ok: true };
      },
      body,
    ),
  )
  .delete('/v1/devices/:id', ({ request, params }) => authorized(request, (s) => revokeDevice(s, input.id(params.id))))
  .get('/v1/events', async ({ request }) => {
    const { actor, device } = await authorized(request, ({ actor, device }) => ({ actor, device }));
    return hints(actor, device, request);
  })
  .get('/v1/vaults', ({ request }) => authorized(request, (s) => directories(s)))
  .put('/v1/vaults/:id', ({ request, params, body }) =>
    authorized(request, (s) => create(s, input.id(params.id), input.vault(body).destroyKey), body),
  )
  .get('/v1/vaults/:id/audit', ({ request, params, query }) =>
    authorized(request, (s) => events(s, input.id(params.id), input.count(query.after ?? '0'))),
  )
  .get('/v1/vaults/:id/changes', ({ request, params, query }) =>
    authorized(request, (s) => changes(s, input.id(params.id), input.count(query.after), input.count(query.epoch))),
  )
  .get('/v1/vaults/:id/objects/:revision', ({ request, params, query }) =>
    authorized(request, (s) =>
      uploadStatus(s, input.id(params.id), input.id(params.revision), input.id(query.item), input.id(query.batch)),
    ),
  )
  .put('/v1/vaults/:id/objects/:revision/:position', ({ request, params, body }) =>
    authorized(
      request,
      (s) => putChunk(s, input.id(params.id), input.id(params.revision), input.count(params.position), body),
      body,
    ),
  )
  .get('/v1/vaults/:id/objects/:revision/:position', ({ request, params }) =>
    authorized(request, (s) =>
      readChunk(s, input.id(params.id), input.id(params.revision), input.count(params.position)),
    ),
  )
  .post('/v1/vaults/:id/commits', ({ request, params, body }) =>
    authorized(
      request,
      (s) => {
        const { batch, epoch } = input.commit(body);
        return commit(s, input.id(params.id), epoch, batch);
      },
      body,
    ),
  )
  .post('/v1/vaults/:id/push', ({ request, params, body }) =>
    authorized(
      request,
      (s) => {
        const { batches, epoch } = input.push(body);
        return push(s, input.id(params.id), epoch, batches);
      },
      body,
    ),
  )
  .post('/v1/vaults/:id/grants', ({ request, params, body }) =>
    authorized(
      request,
      (s) => {
        const grant = input.grant(body);
        return membership(s, input.id(params.id), grant.epoch, grant.member.id, grant.member.item, grant);
      },
      body,
    ),
  )
  .delete('/v1/vaults/:id/grants/:recipient', ({ request, params, query }) =>
    authorized(request, (s) =>
      membership(
        s,
        input.id(params.id),
        input.count(query.epoch),
        input.id(params.recipient),
        query.item === undefined ? null : input.id(query.item),
      ),
    ),
  )
  .post('/v1/vaults/:id/destroy', ({ request, params, body }) =>
    authorized(
      request,
      (s) => {
        const signed = input.destroy(body);
        return destroy(s, input.id(params.id), signed.request, signed.signature);
      },
      body,
    ),
  );

async function start() {
  if (!process.env.DATABASE_URL) throw Error('Missing DATABASE_URL');
  if (process.env.VAULT_RECOVER !== '1') {
    const site = hosted();
    if (site) validateCustody();
    if (process.env.VAULT_REQUIRE_HOSTED === 'true' && (!site || !origins.has(site.website.origin)))
      throw Error('Expected hosted Vault bindings and the Web origin');
  }
  // One active writer per journal. Losing this connection also loses the advisory lock.
  const lease = await pool.connect();
  lease.on('error', stop);
  const tx = new Query(lease);
  requireThat((await tx.first('SELECT pg_try_advisory_lock(1780594154,1) AS acquired'))?.acquired, 503);
  await lease.query('BEGIN');
  for (const file of ['schema.sql', 'identity.sql'])
    await lease.query(await Bun.file(import.meta.dir + '/' + file).text());
  // CREATE TABLE IF NOT EXISTS cannot upgrade a populated preview store. Refuse
  // the old schema before processing erasures or reporting readiness.
  await lease.query('SELECT chunks,file_version FROM vault_revisions LIMIT 0');
  for (const table of ['vault_pairing', 'vault_sessions', 'vault_devices'])
    await lease.query(`SELECT installation FROM ${table} LIMIT 0`);
  for (const table of ['vault_pairing', 'vault_sessions', 'vault_profiles'])
    await lease.query(`SELECT domain FROM ${table} LIMIT 0`);
  await reconcile(tx);
  if (process.env.VAULT_RECOVER === '1') {
    await clearEmergency(tx);
    // A snapshot may predate both a device revocation and a change of sharing scope.
    await lease.query(`
      TRUNCATE vault_sessions,vault_pairing,vault_recovery_requests;
      UPDATE vault_trust SET disabled=true,device_wrap=NULL;
      UPDATE vault_devices SET can_approve=false;
      DELETE FROM vault_grants g USING vaults v WHERE g.vault=v.id AND g.recipient<>v.owner;
      DELETE FROM vault_objects WHERE touched IS NOT NULL;
      UPDATE vaults SET epoch=epoch+1 WHERE NOT destroyed;
    `);
    await lease.query('COMMIT');
    lease.release(true);
    await Promise.all([closeIdentity(), pool.end()]);
    console.info('Erasure replay complete. Pair devices and grant access again.');
    return;
  }
  await lease.query('COMMIT');
  const stopAlerts = startAlerts(pool);
  const server = Bun.serve({
    hostname: process.env.VAULT_HOST ?? '127.0.0.1',
    port: Number(process.env.PORT ?? 8080),
    idleTimeout: 30,
    fetch(request) {
      if (draining) return new Response(null, { status: 503 });
      return track(Promise.resolve(app.fetch(request)));
    },
  });

  // Start after listen and schedule the next page only when this one has settled.
  let cleanup: ReturnType<typeof setTimeout> | undefined;
  let cutoff: string | undefined;
  async function cleanUploads() {
    let delay: number;
    try {
      cutoff = await track(expireUploadPage(pool, cutoff));
      delay = cutoff ? 10 : 60 * 60 * 1000;
    } catch {
      console.error('Vault upload cleanup failed. Retrying.');
      delay = 30_000;
    }
    if (!draining) cleanup = setTimeout(cleanUploads, delay);
  }
  void cleanUploads();

  async function shutdown() {
    if (draining) return;
    draining = true;
    clearTimeout(cleanup);
    for (const subscriber of subscribers) subscriber.close();
    await Promise.all([server.stop(false), stopAlerts?.(), Promise.allSettled(active)]);
    // Keep the single-writer lease through the last commit, including erasure.
    await closeIdentity();
    lease.release(true);
    await pool.end();
    process.off('SIGINT', signal);
    process.off('SIGTERM', signal);
  }
  const signal = () => void shutdown().catch(stop);
  process.on('SIGINT', signal);
  process.on('SIGTERM', signal);
}

await start().catch(stop);
