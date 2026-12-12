import { createServer, type Server } from 'node:http';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { readErasureStatus } from '../../../src/access/erasure.ts';
import { routeOf } from '../../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { accountDeletionRuntime, drainEffects } from '../../support/account-deletion.ts';
import { workerTestEnv } from '../../support/worker-env.ts';
import type { NativeContentSystem } from './native-system.ts';

export type Person = { accountId: string; bearer: string; websiteBearer?: string };
type Thread = { id: string; firstPost: { id: string; revisionId: string } };
type FakeStore = {
  endpoint: string;
  objects: Map<string, Buffer>;
  failingMedia: Set<string>;
  failedDeletes: ReadonlySet<string>;
  close(): Promise<void>;
};

function fakeObjectServer(beforeDelete?: (key: string) => Promise<void>): Promise<FakeStore> {
  const objects = new Map<string, Buffer>();
  const failingMedia = new Set<string>();
  const failedDeletes = new Set<string>();
  const server: Server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const encodedKey = url.pathname.split('/').slice(2).join('/');
    const key = encodedKey ? encodedKey.split('/').map(decodeURIComponent).join('/') : '';
    if (request.method === 'GET' && url.searchParams.has('list-type')) {
      const prefix = url.searchParams.get('prefix') ?? '';
      const keys = [...objects.keys()].filter((candidate) => candidate.startsWith(prefix)).sort();
      const contents = keys
        .map(
          (candidate) =>
            `<Contents><Key>${encodeURIComponent(candidate)}</Key><Size>${objects.get(candidate)!.length}</Size></Contents>`,
        )
        .join('');
      response.writeHead(200, { 'content-type': 'application/xml' });
      response.end(
        `<ListBucketResult><EncodingType>url</EncodingType><Prefix>${encodeURIComponent(prefix)}</Prefix><KeyCount>${keys.length}</KeyCount><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`,
      );
      return;
    }
    if (request.method === 'PUT') {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      objects.set(key, Buffer.concat(chunks));
      response.writeHead(200);
      response.end();
      return;
    }
    if (request.method === 'GET') {
      const value = objects.get(key);
      if (!value) {
        response.writeHead(404, { 'content-type': 'application/xml' });
        response.end('<Error><Code>NoSuchKey</Code></Error>');
        return;
      }
      response.writeHead(200, { 'content-length': String(value.length) });
      response.end(value);
      return;
    }
    if (request.method === 'DELETE') {
      await beforeDelete?.(key);
      const failed = [...failingMedia].find((mediaId) => key.startsWith(`m/${mediaId}/`));
      if (failed) {
        failedDeletes.add(failed);
        response.writeHead(500);
        response.end();
        return;
      }
      objects.delete(key);
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(405);
    response.end();
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('Fake storage did not bind a TCP port'));
      resolve({
        endpoint: `http://127.0.0.1:${address.port}`,
        objects,
        failingMedia,
        failedDeletes,
        close: () => new Promise<void>((done, fail) => server.close((error) => (error ? fail(error) : done()))),
      });
    });
  });
}

export async function erasureFixture(
  system: NativeContentSystem,
  options: {
    label: string;
    grant(person: Person, resourceId: string, actions: string[]): Promise<void>;
    beforeDelete?(key: string): Promise<void>;
  },
) {
  const { grant, label } = options;
  let worker: ChildProcessWithoutNullStreams | undefined;
  let workerOutput = '';
  const staff = (): Person => ({ accountId: system.actors.other.actor.accountId, bearer: system.actors.other.bearer });
  const idempotency = () => JSON.stringify(crypto.randomUUID());
  await bootstrapRelease(system.database.pool, bundledRelease);
  const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#234567' } })
    .png()
    .toBuffer();

  async function call<T>(person: Person, method: string, path: string, body?: unknown, head?: string): Promise<T> {
    const response = await system.kernel.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${person.bearer}`,
          ...(method === 'GET' ? {} : { 'idempotency-key': idempotency() }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(head ? { 'if-match': JSON.stringify(head) } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path} returned ${response.status}: ${text}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const { realm } = await call<{ realm: { realmId: string; headRevisionId: string } }>(staff(), 'POST', '/v1/realms', {
    title: `${label} erasure realm`,
    visibility: 'public',
    contextId: GLOBAL_CONTEXT,
  });
  const { subject: scheme } = await call<{ subject: { id: string } }>(staff(), 'POST', '/v1/subjects', {
    type: 'skos:ConceptScheme',
    labels: { en: `${label} erasure scheme` },
  });
  const { subject: concept } = await call<{ subject: { id: string } }>(staff(), 'POST', '/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: `${label} erasure board` },
    statements: {
      'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.id } }],
    },
  });
  await call(staff(), 'PUT', `/v1/realms/${realm.realmId}/boardScheme`, { schemeId: scheme.id }, realm.headRevisionId);
  const { board } = await call<{ board: { id: string } }>(staff(), 'POST', `/v1/realms/${realm.realmId}/audiences`, {
    conceptId: concept.id,
    title: `${label} erasure board`,
    visibility: 'published',
  });
  const boardId = board.id;
  const boardSubjectId = concept.id;
  const fake = await fakeObjectServer(options.beforeDelete);

  async function createPerson(): Promise<Person> {
    return (await accountDeletionRuntime(system).person()) as Person;
  }

  async function createThread(person: Person, title: string, visibility: 'published' | 'draft' = 'published') {
    if (person.accountId !== staff().accountId) await grant(person, boardId, ['thread:create', 'board:read']);
    return (
      await call<{ thread: Thread }>(person, 'POST', '/v1/threads', {
        boardId,
        title,
        visibility,
        body: fromPlainText(`${title} body`),
        licence: 'CC0-1.0',
        subjectIds: [],
      })
    ).thread;
  }

  async function upload(person: Person, containerId: string, purpose: 'avatar' | 'post-image' = 'post-image') {
    const uploader = { ...person, bearer: person.websiteBearer! };
    const digest = createHash('sha256').update(png).digest('hex');
    const reservation = await call<{ media: { id: string; reservationRequestId: string } }>(
      uploader,
      'POST',
      '/v1/media',
      {
        containerId,
        purpose,
        mediaType: 'image/png',
        byteCount: png.length,
        sha256: digest,
      },
    );
    const id = reservation.media.id;
    fake.objects.set(`m/${id}/original`, png);
    await call(uploader, 'POST', `/v1/media/${id}:complete`, {
      containerId,
      reservationRequestId: reservation.media.reservationRequestId,
      byteCount: png.length,
      sha256: digest,
    });
    return id;
  }

  async function grantMediaCreate(person: Person, resourceId = person.accountId) {
    if (resourceId !== person.accountId) {
      await grant(person, resourceId, ['media:create']);
      return;
    }
    const route = routeOf(resourceId)!;
    await system.database.pool.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     VALUES ($1,$2,$3,'media:create','(,)'::tstzrange,$4) ON CONFLICT DO NOTHING`,
      [route, resourceId, person.accountId, crypto.randomUUID()],
    );
  }

  async function waitUntil(predicate: () => Promise<boolean>, label: string, timeout = 120_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await predicate()) return;
      await Bun.sleep(25);
    }
    throw new Error(`Timed out waiting for ${label}: ${workerOutput}`);
  }

  async function waitMediaReady(id: string) {
    await waitUntil(async () => {
      const { rows } = await system.database.pool.query<{
        state: string;
        collection_pending: boolean;
        erased: boolean;
        taken_down: boolean;
      }>('SELECT state, collection_pending, erased, taken_down FROM content.media WHERE route=$1 AND media_id=$2', [
        routeOf(id),
        id,
      ]);
      return rows[0]?.state === 'available' && !rows[0].collection_pending && !rows[0].erased && !rows[0].taken_down;
    }, `media ${id} processing`);
  }

  async function waitParticipant(person: Person, participant: 'content' | 'delivery', outcome: 'erased' | 'none') {
    await waitUntil(async () => {
      const status = await readErasureStatus(system.database.pool, person.accountId);
      return status?.participants[participant]?.outcome === outcome;
    }, `the ${participant} acknowledgement for ${person.accountId}`);
  }

  async function drainRelays() {
    const { rows } = await system.database.pool.query<{ partition_no: number }>(
      'SELECT partition_no FROM core.partition WHERE position>0',
    );
    for (const row of rows) await drainEffects(system.database.pool, row.partition_no, { deadlineMs: 120_000 });
  }

  async function startWorker(options: { holdAccountUploadIndex?: boolean } = {}) {
    if (worker && worker.exitCode === null) return;
    const url = system.database.pool.options.connectionString;
    if (!url) throw new Error('Native database URL is missing');
    workerOutput = '';
    const child = spawn(
      process.execPath,
      [
        'run',
        new URL('./disclosure-fixtures.ts', import.meta.url).pathname,
        '--disclosure-worker',
        ...(options.holdAccountUploadIndex ? ['--hold-account-upload-index'] : []),
      ],
      {
        env: workerTestEnv({
          ...process.env,
          DATABASE_URL: url,
          CONTENT_TEST_STORAGE: fake.endpoint,
          CONTENT_TEST_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
          CONTENT_TEST_DISABLE_ERASURE_PARTICIPANT: 'false',
        }),
        stdio: 'pipe',
      },
    );
    worker = child;
    child.stderr.on('data', (chunk) => {
      workerOutput += chunk;
    });
    const ready = new Promise<void>((resolve, reject) => {
      const lines = createInterface({ input: child.stdout });
      lines.on('line', (line) => {
        workerOutput += `${line}\n`;
        if (line === 'ready') resolve();
      });
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`Content worker exited ${code}: ${workerOutput}`)));
    });
    await ready;
  }

  async function stopWorker() {
    if (!worker?.pid || worker.exitCode !== null || worker.signalCode !== null) return;
    const exiting = once(worker, 'exit');
    worker.stdin.end('stop\n');
    await exiting;
  }

  function releaseHeldAccountUploadIndex() {
    if (!worker || worker.exitCode !== null) throw new Error('Disclosure worker is not running');
    worker.stdin.write('release-account-upload-index\n');
  }

  async function close() {
    try {
      await stopWorker();
    } finally {
      await fake.close();
    }
  }

  try {
    await startWorker();
    await drainRelays();
    return {
      boardId,
      boardSubjectId,
      fake,
      png,
      staff,
      call,
      createPerson,
      createThread,
      upload,
      grantMediaCreate,
      waitUntil,
      waitMediaReady,
      waitParticipant,
      drainRelays,
      startWorker,
      stopWorker,
      releaseHeldAccountUploadIndex,
      get workerOutput() {
        return workerOutput;
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
